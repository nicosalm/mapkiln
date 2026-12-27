// The only way to change a world (D25). Each command validates its input and applies exactly
// one transaction tagged with the session's origin, so one gesture is one undo step for its
// author only.
import {
	DEFAULT_PIECE_LOOK,
	isPieceLook,
	LABEL_OFFSET,
	LABEL_SIZE_SCALE,
	type PaperOffset,
	PEAK_SCALE,
	PEAK_SHAPES,
	PIECE,
	PLACES_ROUND_A_MARK,
	POINT_ANCHORS,
	type PointAnchor,
	type PointKind,
	type RouteEnd,
	SEEDED_TYPES,
	type SeededType,
	SHEET_PARTS,
	type SheetPart,
	type SurfaceValue,
} from '@map/engine';
import type { Bounds, Ring } from '@map/scene';
import { isTypeface } from '@map/text';
import * as Y from 'yjs';
import { enclosing, surfaceWithin, worldEdges } from './edges';
import { encodeRings, GeometryKind } from './geometry';
import { readDescription } from './read';
import {
	ColorSchema,
	type DescriptionPart,
	LabelSizeScaleSchema,
	type LocatorRecord,
	LocatorSchema,
	MAX_CLASS_ID_LENGTH,
	MAX_DESCRIPTION_LENGTH,
	MAX_ID_LENGTH,
	MAX_MENTIONS,
	MAX_NAME_LENGTH,
	MAX_PATH_POINTS,
	MAX_ROUGHNESS,
	MAX_ROUTE_BENDS,
	MAX_SUBTITLE_LENGTH,
	type PaintLayerRole,
	type PaintOpRecord,
	type PatchRecord,
	PatchSchema,
	PeakIdSchema,
	PeakOffsetSchema,
	PeakScaleSchema,
	SettingIdSchema,
	SettingValueSchema,
	StyleRefSchema,
	type Surface,
	type WorldMeta,
} from './schema';
import {
	ANCHOR_KEYS,
	EDITED_ROOTS,
	ENTITY_KEYS,
	entitiesMap,
	entityName,
	FEATURE_ANCHOR,
	FEATURE_KEYS,
	featuresMap,
	fieldDefsMap,
	LABEL_KEYS,
	layerOps,
	META_KEYS,
	metaMap,
	PEAK_PARTS,
	PEAK_TARGET,
	type PeakPart,
	POLITY,
	patchesMap,
	peakPatchKey,
	pieceFeatures,
	pointFeatures,
	pointKind,
	REGION_LAYERS,
	ROUTE,
	readMeta,
	readSheet,
	routeFeatures,
	settingsMap,
	ZONE,
	zoneFeatures,
} from './world';

const MIN_RING_COORDINATES = 6;

export class InvalidCommandError extends Error {}

export interface Session {
	doc: Y.Doc;
	userId: string;
	/** Transaction origin for this session's edits; the undo manager tracks only these. */
	origin: object;
	undo: Y.UndoManager;
}

export function createSession(doc: Y.Doc, userId: string): Session {
	const origin = { userId };
	const undo = new Y.UndoManager(
		// Of the metadata, only what a session's own commands write is undone: the style, never the schema.
		EDITED_ROOTS.map((root) => doc.getMap(root)),
		{ trackedOrigins: new Set([origin]), captureTimeout: 0 },
	);
	return { doc, userId, origin, undo };
}

/** What a stroke paints: land or water on the surface, or a class (null clears) on an area layer. */
export type PaintTarget =
	| { layer: 'surface'; value: SurfaceValue }
	| { layer: 'relief' | 'cover'; value: string | null };

export interface PaintStroke {
	target: PaintTarget;
	/** Rings in world meters, painted together (nonzero). */
	shape: readonly Ring[];
	corridorM: number;
	roughness: number;
	/** Wall-clock time in ms; passed in so commands stay deterministic in tests. */
	now: number;
	id: string;
}

function encodeValue(target: PaintTarget): PaintOpRecord['value'] {
	switch (target.layer) {
		case 'surface':
			return { surface: target.value };
		case 'relief':
			return target.value === null ? null : { relief: target.value };
		case 'cover':
			return target.value === null ? null : { cover: target.value };
	}
}

function validClass(classId: unknown): classId is string {
	return typeof classId === 'string' && classId.length > 0 && classId.length <= MAX_CLASS_ID_LENGTH;
}

export function validId(id: unknown): id is string {
	return typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH;
}

function validTarget(target: PaintTarget): boolean {
	if (target.layer === 'surface') return target.value === 'land' || target.value === 'water';
	return target.value === null || validClass(target.value);
}

/** The rings of a stroke that enclose something: a stroke needs one at least. */
function strokeRings(shape: readonly Ring[]): Ring[] {
	const rings = shape.filter((ring) => ring.length >= MIN_RING_COORDINATES);
	if (rings.length === 0) throw new InvalidCommandError('A stroke needs at least one ring');
	return rings;
}

export function paintStroke(session: Session, stroke: PaintStroke): void {
	const rings = strokeRings(stroke.shape);
	if (!validTarget(stroke.target)) throw new InvalidCommandError('Unknown paint value');
	if (!Number.isFinite(stroke.corridorM) || stroke.corridorM < 0) {
		throw new InvalidCommandError('Corridor must be a non-negative distance');
	}
	if (!(stroke.roughness >= 0 && stroke.roughness <= MAX_ROUGHNESS)) {
		throw new InvalidCommandError(`Roughness must be between 0 and ${MAX_ROUGHNESS}`);
	}
	const { quantum } = readMeta(session.doc).surface;
	const record: PaintOpRecord = {
		id: stroke.id,
		value: encodeValue(stroke.target),
		geom: encodeRings(rings, GeometryKind.polygon, quantum),
		corridor: Math.round(stroke.corridorM / quantum),
		roughness: stroke.roughness,
		by: session.userId,
		editedAt: stroke.now,
	};
	const layer: PaintLayerRole = stroke.target.layer;
	session.doc.transact(() => layerOps(session.doc, layer).push([record]), session.origin);
}

/** Paints several strokes as one undo step. */
export function paintStrokes(session: Session, strokes: readonly PaintStroke[]): void {
	session.doc.transact(() => {
		for (const stroke of strokes) paintStroke(session, stroke);
	}, session.origin);
}

export interface WorldSettingChange {
	/** The setting's id, as the packs list it. */
	id: string;
	/** Its new value, or null to go back to the packs' own. */
	value: number | null;
}

/**
 * Sets one of the world's own settings (PLAN D61), or clears it. Whether the id means
 * anything, and what range its value is kept to, is decided where settings are applied.
 */
export function setWorldSetting(session: Session, { id, value }: WorldSettingChange): void {
	if (!SettingIdSchema.safeParse(id).success) throw new InvalidCommandError('Unknown setting');
	if (value !== null && !SettingValueSchema.safeParse(value).success) {
		throw new InvalidCommandError('A setting is a finite number');
	}
	const settings = settingsMap(session.doc);
	session.doc.transact(() => {
		if (value === null) settings.delete(id);
		else settings.set(id, value);
	}, session.origin);
}

/**
 * Sets the style the world is drawn in (DATA_MODEL §4.1), as one undo step. Whether the
 * reference names a style this app has is decided where styles are resolved.
 */
export function setWorldStyle(session: Session, style: string): void {
	if (!StyleRefSchema.safeParse(style).success) throw new InvalidCommandError('Unknown style');
	const meta = metaMap(session.doc);
	if (meta.get(META_KEYS.defaultStyle) === style) return;
	session.doc.transact(() => meta.set(META_KEYS.defaultStyle, style), session.origin);
}

/**
 * Sets the line under the world's name on the sheet (PLAN D133), as one undo step; blank clears
 * it, and none where it is as it was.
 */
export function setWorldSubtitle(session: Session, text: string): void {
	const subtitle = text.trim();
	if (subtitle.length > MAX_SUBTITLE_LENGTH)
		throw new InvalidCommandError('A subtitle is one short line');
	const meta = metaMap(session.doc);
	if ((meta.get(META_KEYS.subtitle) ?? '') === subtitle) return;
	session.doc.transact(() => {
		if (subtitle) meta.set(META_KEYS.subtitle, subtitle);
		else meta.delete(META_KEYS.subtitle);
	}, session.origin);
}

/**
 * Sets what the world's distances are written in (PLAN D134), as one undo step; none for the
 * units it has. Geometry stays in meters: only what is shown and what counts as round changes.
 */
export function setWorldUnits(session: Session, units: WorldMeta['units']): void {
	if (units !== 'km' && units !== 'mi') throw new InvalidCommandError('Unknown units');
	const meta = metaMap(session.doc);
	if (meta.get(META_KEYS.units) === units) return;
	session.doc.transact(() => meta.set(META_KEYS.units, units), session.origin);
}

/**
 * Sets the world's names in another typeface (PLAN D82): one undo step. The one it has already
 * adds none.
 */
export function setWorldTypeface(session: Session, typeface: string): void {
	if (!isTypeface(typeface)) throw new InvalidCommandError('Unknown typeface');
	const meta = metaMap(session.doc);
	if (meta.get(META_KEYS.typeface) === typeface) return;
	session.doc.transact(() => meta.set(META_KEYS.typeface, typeface), session.origin);
}

/**
 * Shows these parts of the sheet a print is laid on and no other (PLAN M6): one undo step, and
 * none where they are as they were. They are kept in the order the sheet lists them.
 */
export function setSheetParts(session: Session, parts: readonly SheetPart[]): void {
	if (parts.some((part) => !SHEET_PARTS.includes(part))) {
		throw new InvalidCommandError('Unknown part of a sheet');
	}
	const shown = SHEET_PARTS.filter((part) => parts.includes(part));
	const meta = metaMap(session.doc);
	const now = readSheet(meta.get(META_KEYS.sheet));
	if (now.length === shown.length && now.every((part, k) => part === shown[k])) return;
	session.doc.transact(() => meta.set(META_KEYS.sheet, { parts: shown }), session.origin);
}

/**
 * The shortest and longest a world's side may run (PLAN D133). Past the longest, the sea floor,
 * worked out over the whole world, grows costly to derive; under the shortest no map is worth
 * framing.
 */
export const WORLD_SIDE_M = { least: 200_000, most: 16_000_000 } as const;

/**
 * Moves the world's edges to these, to its quantum, as one undo step; none where they are as
 * they were. What lies past them is hidden, never deleted (`cutOff` says what).
 */
export function resizeWorld(session: Session, edges: Bounds): void {
	const sides = [edges.maxX - edges.minX, edges.maxY - edges.minY];
	const finite = [edges.minX, edges.minY, edges.maxX, edges.maxY].every(Number.isFinite);
	if (!finite || sides.some((side) => !(side >= WORLD_SIDE_M.least && side <= WORLD_SIDE_M.most))) {
		throw new InvalidCommandError('A world runs 200 km to 16,000 km on each side');
	}
	const meta = metaMap(session.doc);
	const now = readMeta(session.doc).surface;
	const next = surfaceWithin(now, edges);
	const same =
		next.width === now.width &&
		next.height === now.height &&
		next.originX === (now.originX ?? 0) &&
		next.originY === (now.originY ?? 0);
	if (same) return;
	const weather = enclosing(readMeta(session.doc).weather ?? worldEdges(now), worldEdges(next));
	session.doc.transact(() => {
		meta.set(META_KEYS.surface, next);
		meta.set(META_KEYS.weather, weather);
	}, session.origin);
}

/** A point on the ground, in world meters. */
export interface SeedPoint {
	x: number;
	y: number;
}

export function validName(name: string): string {
	const trimmed = name.trim();
	if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH) {
		throw new InvalidCommandError(`A name is 1 to ${MAX_NAME_LENGTH} characters`);
	}
	return trimmed;
}

/** A kind of thing a seed names: a zone is none, it holds on by the ground painted for it. */
function seededType(type: unknown): SeededType {
	const known = SEEDED_TYPES.find((candidate) => candidate === type);
	if (!known) throw new InvalidCommandError('Unknown kind of thing to name by a point');
	return known;
}

/** A point of the world as the document keeps it: a name holds on to none beyond the world's edge. */
function pointOf(doc: Y.Doc, { x, y }: SeedPoint): Uint8Array {
	const { surface } = readMeta(doc);
	if (!insideWorld(surface, x, y))
		throw new InvalidCommandError('A name holds on to a point inside the world');
	return encodeRings([Float64Array.of(x, y)], GeometryKind.point, surface.quantum);
}

/** A seed as the document keeps it: where its type's geometry comes from (DATA_MODEL §4.4). */
function locatorOf(doc: Y.Doc, type: SeededType, point: SeedPoint): LocatorRecord {
	const seed = pointOf(doc, point);
	const layerId = REGION_LAYERS[type];
	return layerId ? { kind: 'region', layerId, seed } : { kind: 'course', seed };
}

/**
 * A new entity's record, with its type, name and locator, and its label's record (DATA_MODEL
 * §4.7) made with it: parts of the label two people set at once then land in one record and
 * both stand, where two records made at once would leave only one.
 */
function newEntity(type: string, name: string, locator: LocatorRecord): Y.Map<unknown> {
	const entity = new Y.Map<unknown>();
	entity.set(ENTITY_KEYS.type, type);
	entity.set(ENTITY_KEYS.name, name);
	entity.set(ENTITY_KEYS.locator, locator);
	entity.set(ENTITY_KEYS.label, new Y.Map<unknown>());
	return entity;
}

export function entityOf(doc: Y.Doc, id: string): Y.Map<unknown> {
	const entity = entitiesMap(doc).get(id);
	if (!(entity instanceof Y.Map)) throw new InvalidCommandError('Nothing has that name to change');
	return entity;
}

export interface NewName {
	id: string;
	type: SeededType;
	/** The point that says which thing of its type is meant. */
	seed: SeedPoint;
	name: string;
}

/**
 * Names a thing by pointing at it (DATA_MODEL §4.4): a new entity whose seed lies in the
 * thing. Whether anything of that type stands there is found on every derive, not here.
 */
export function nameThing(session: Session, { id, type, seed, name }: NewName): void {
	if (!validId(id)) throw new InvalidCommandError('Unknown id');
	const entities = entitiesMap(session.doc);
	if (entities.has(id)) throw new InvalidCommandError('That name exists already');
	const named = validName(name);
	const known = seededType(type);
	const locator = locatorOf(session.doc, known, seed);
	session.doc.transact(() => {
		entities.set(id, newEntity(known, named, locator));
	}, session.origin);
}

/** Gives an entity another name. The name it has already adds no undo step. */
export function renameEntity(session: Session, { id, name }: { id: string; name: string }): void {
	const entity = entityOf(session.doc, id);
	const named = validName(name);
	if (entity.get(ENTITY_KEYS.name) === named) return;
	session.doc.transact(() => entity.set(ENTITY_KEYS.name, named), session.origin);
}

/** Blank lines past one between paragraphs: three line breaks or more, with nothing between. */
const EXTRA_BLANK_LINES = /\n{3,}/g;
/** Spaces and tabs at a line's end, which show nothing. */
const LINE_END_SPACE = /[ \t]+\n/g;
const OTHER_LINE_BREAKS = /\r\n?/g;

/**
 * A description as it is kept, its whitespace tidied as text fields keep it: one kind of line
 * break, nothing at a line's end, at most one blank line between paragraphs, and nothing at the
 * start or the end. Words beside a mention keep their spaces.
 */
export function keptDescription(description: readonly DescriptionPart[]): DescriptionPart[] {
	const parts: DescriptionPart[] = [];
	for (const part of description) {
		const last = parts.at(-1);
		if ('mention' in part) parts.push({ mention: part.mention, name: part.name });
		else if (last && 'text' in last) last.text += part.text;
		else parts.push({ text: part.text });
	}
	for (const part of parts) {
		if (!('text' in part)) continue;
		part.text = part.text
			.replace(OTHER_LINE_BREAKS, '\n')
			.replace(LINE_END_SPACE, '\n')
			.replace(EXTRA_BLANK_LINES, '\n\n');
	}
	const first = parts[0];
	if (first && 'text' in first) first.text = first.text.trimStart();
	const end = parts.at(-1);
	if (end && 'text' in end) end.text = end.text.trimEnd();
	return parts.filter((part) => !('text' in part) || part.text.length > 0);
}

/**
 * Describes a named thing in words of its own, which may mention other named things, each by
 * its id and the name it has as it is mentioned: one undo step, and none where it reads as it
 * did. A description with nothing in it takes the description away.
 */
export function describeEntity(
	session: Session,
	{ id, description }: { id: string; description: readonly DescriptionPart[] },
): void {
	const entity = entityOf(session.doc, id);
	const parts = checkedDescription(description);
	if (!describesAnew(entity, parts)) return;
	session.doc.transact(() => writeDescription(entity, parts), session.origin);
}

/** A description as it is kept, once it is found to fit: throws where it does not. */
export function checkedDescription(description: readonly DescriptionPart[]): DescriptionPart[] {
	const parts = keptDescription(description);
	let length = 0;
	let mentions = 0;
	for (const part of parts) {
		if ('text' in part) {
			length += part.text.length;
			continue;
		}
		if (!validId(part.mention)) throw new InvalidCommandError('A mention names no one');
		const name = part.name.trim();
		if (name.length === 0 || name.length > MAX_NAME_LENGTH) {
			throw new InvalidCommandError('A mention has no name');
		}
		length += part.name.length;
		mentions += 1;
	}
	if (length > MAX_DESCRIPTION_LENGTH || mentions > MAX_MENTIONS) {
		throw new InvalidCommandError('That description is too long');
	}
	return parts;
}

/**
 * Describes the world itself, as `describeEntity` describes one of its things: one undo step, and none
 * where it reads as it did.
 */
export function describeWorld(session: Session, description: readonly DescriptionPart[]): void {
	const meta = metaMap(session.doc);
	const parts = checkedDescription(description);
	if (!describesAnew(meta, parts)) return;
	session.doc.transact(() => writeDescription(meta, parts), session.origin);
}

/** Whether a checked description reads otherwise than the one now in an entity's record, or in the world's metadata. */
export function describesAnew(record: Y.Map<unknown>, parts: readonly DescriptionPart[]): boolean {
	const now = readDescription(record.get(ENTITY_KEYS.description)) ?? [];
	return JSON.stringify(now) !== JSON.stringify(parts);
}

/** Writes a checked description into such a record, inside a transaction the caller holds. */
export function writeDescription(record: Y.Map<unknown>, parts: readonly DescriptionPart[]): void {
	if (parts.length === 0) record.delete(ENTITY_KEYS.description);
	else record.set(ENTITY_KEYS.description, [...parts]);
}

/** Points an entity's name at another place: its seed moves, its type stays. */
export function moveSeed(session: Session, { id, seed }: { id: string; seed: SeedPoint }): void {
	const entity = entityOf(session.doc, id);
	const locator = locatorOf(session.doc, seededType(entity.get(ENTITY_KEYS.type)), seed);
	session.doc.transact(() => entity.set(ENTITY_KEYS.locator, locator), session.origin);
}

/**
 * Takes a name off the map: the entity goes, the thing it named stays. A zone is nothing but
 * its name and the ground painted for it, so a zone's ground goes with its name; so does a
 * settlement, a site or a piece, which is nothing but its name and the point it was put at. A polity
 * is its name and the land painted for it: with its name gone, that land is held by no one,
 * and the strokes painted for it stay where they are, so an undo brings back all of it. A
 * road stays as it was drawn, with no name.
 */
export function removeEntity(session: Session, id: string): void {
	const { doc } = session;
	const entity = entityOf(doc, id);
	const type = entity.get(ENTITY_KEYS.type);
	const made =
		type === ZONE
			? zoneFeatures(doc)
			: type === PIECE
				? pieceFeatures(doc)
				: pointKind(type)
					? pointFeatures(doc)
					: [];
	const own = made.filter(([, feature]) => feature.get(FEATURE_KEYS.entityId) === id);
	const roads =
		type === ROUTE
			? routeFeatures(doc).filter(([, feature]) => feature.get(FEATURE_KEYS.entityId) === id)
			: [];
	doc.transact(() => {
		letGo(doc, id);
		for (const [featureId] of own) featuresMap(doc).delete(featureId);
		for (const [, road] of roads) road.delete(FEATURE_KEYS.entityId);
	}, session.origin);
}

/**
 * Deletes an entity within a change, however it goes: what mentions or names it keeps the name
 * it bore, and the fields asked of it alone go with it.
 */
function letGo(doc: Y.Doc, id: string): void {
	const mentioning = mentionsOf(doc, id);
	const naming = fieldsNaming(doc, id);
	for (const field of fieldsOfOnly(doc, id)) fieldDefsMap(doc).delete(field);
	entitiesMap(doc).delete(id);
	for (const [other, description] of mentioning) other.set(ENTITY_KEYS.description, description);
	for (const [values, field, value] of naming) values.set(field, value);
}

/**
 * Every field value that names a thing under another name than it bears now, as it is to read
 * once the thing is gone: with the name it bore as it went, as a mention of it does.
 */
function fieldsNaming(doc: Y.Doc, id: string): [Y.Map<unknown>, string, unknown][] {
	const name = entityName(doc, id);
	if (name === undefined) return [];
	const naming: [Y.Map<unknown>, string, unknown][] = [];
	entitiesMap(doc).forEach((other) => {
		const values = other instanceof Y.Map ? other.get(ENTITY_KEYS.fields) : undefined;
		if (!(values instanceof Y.Map)) return;
		values.forEach((value, field) => {
			const named = value as { entity?: unknown; name?: unknown } | null;
			if (named?.entity === id && named.name !== name)
				naming.push([values, field, { ...named, name }]);
		});
	});
	return naming;
}

/** The world's own fields asked of this one thing alone: they go with it. */
function fieldsOfOnly(doc: Y.Doc, id: string): string[] {
	const fields: string[] = [];
	fieldDefsMap(doc).forEach((record, field) => {
		const scope =
			record instanceof Y.Map
				? (record.get('scope') as { entity?: unknown } | undefined)
				: undefined;
		if (scope?.entity === id) fields.push(field);
	});
	return fields;
}

/**
 * Every description that mentions a named thing under another name than it bears now, as it is
 * to read once the thing is gone: with the name it bore as it went, which a mention of a thing
 * gone stands by. Written in the change that takes the thing away, however it goes.
 */
function mentionsOf(doc: Y.Doc, id: string): [Y.Map<unknown>, DescriptionPart[]][] {
	const name = entityName(doc, id);
	if (name === undefined) return [];
	const mentioning: [Y.Map<unknown>, DescriptionPart[]][] = [];
	const look = (record: Y.Map<unknown>) => {
		const description = readDescription(record.get(ENTITY_KEYS.description));
		if (
			!description?.some((part) => 'mention' in part && part.mention === id && part.name !== name)
		)
			return;
		mentioning.push([
			record,
			description.map((part) =>
				'mention' in part && part.mention === id ? { ...part, name } : part,
			),
		]);
	};
	// The world's own description may mention it too.
	look(metaMap(doc));
	entitiesMap(doc).forEach((other) => {
		if (other instanceof Y.Map) look(other);
	});
	return mentioning;
}

export interface LabelPlacement {
	/** The entity whose name is placed. */
	id: string;
	/**
	 * Where the name is put, or null to let it stand by itself again: for a zone's or a
	 * polity's, the point of its ground it stands nearest; for a river's or a road's, the point
	 * of its line it is set on, the nearest to this.
	 */
	at: SeedPoint | null;
}

/** The types of entity whose names are put at a point: the name of ground painted for it, a river's, a road's. */
const PUT_AT: readonly unknown[] = [ZONE, POLITY, 'watercourse', ROUTE];

/**
 * Puts a name's label at a point (DATA_MODEL §4.7), or lets it place itself again: one undo
 * step. A zone's or a polity's name stands nearest that point of its ground, and a river's or a
 * road's is set on its line there; a name a seed holds of anything else stands at its seed, and
 * is moved by moving that, and a settlement's or a site's is put round its mark. Whether the
 * point lies on the ground or the line is found on every derive, not here: off its ground, a
 * name stands where the ground is roomiest, and a line's is set on its line nearest the point.
 */
export function setLabelPlacement(session: Session, { id, at }: LabelPlacement): void {
	const entity = entityOf(session.doc, id);
	const type = entity.get(ENTITY_KEYS.type);
	if (!PUT_AT.includes(type)) {
		throw new InvalidCommandError(
			pointKind(type)
				? 'That name is put round its mark'
				: 'That name stands at its seed: move its seed',
		);
	}
	const placement = at === null ? undefined : { manual: { pos: pointOf(session.doc, at) } };
	setLabelPart(session, entity, LABEL_KEYS.placement, placement);
}

/** Where round its mark a settlement's or a site's name is put: in one of its places, or as far from it on paper. */
export type BesideMark = { place: number } | { offsetMm: PaperOffset };

/**
 * Puts a settlement's or a site's name round its mark (DATA_MODEL §4.7): in one of the places a
 * name is tried in there, or as far from the mark as it was taken, on paper; or lets it find its
 * place again. One undo step. A name put there stands there whatever else does.
 */
export function setNameBeside(
	session: Session,
	{ id, beside }: { id: string; beside: BesideMark | null },
): void {
	const entity = entityOf(session.doc, id);
	if (!pointKind(entity.get(ENTITY_KEYS.type))) {
		throw new InvalidCommandError('Only the name of a settlement or a site is put round its mark');
	}
	setLabelPart(session, entity, LABEL_KEYS.placement, beside ? besideRecord(beside) : undefined);
}

function besideRecord(beside: BesideMark): { manual: BesideMark } {
	if ('place' in beside) {
		const { place } = beside;
		if (!Number.isInteger(place) || place < 0 || place >= PLACES_ROUND_A_MARK) {
			throw new InvalidCommandError(`A name is put in one of ${PLACES_ROUND_A_MARK} places`);
		}
		return { manual: { place } };
	}
	const { x, y } = beside.offsetMm;
	if (!(Number.isFinite(x) && Number.isFinite(y) && Math.hypot(x, y) <= LABEL_OFFSET.mostMm)) {
		throw new InvalidCommandError(`A name is put within ${LABEL_OFFSET.mostMm} mm of its mark`);
	}
	return { manual: { offsetMm: { x, y } } };
}

/** Hides a name's label, or shows it again (DATA_MODEL §4.7): one undo step. The name stays. */
export function setLabelHidden(
	session: Session,
	{ id, hidden }: { id: string; hidden: boolean },
): void {
	setLabelPart(session, entityOf(session.doc, id), LABEL_KEYS.hidden, hidden ? true : undefined);
}

/**
 * Sets a name larger or smaller than its style sets it (DATA_MODEL §4.7), as a share of every
 * size it is set at: one undo step. A share of one lets the style's sizes stand.
 */
export function setLabelSize(session: Session, { id, scale }: { id: string; scale: number }): void {
	if (!LabelSizeScaleSchema.safeParse(scale).success) {
		throw new InvalidCommandError(
			`A name is set at ${LABEL_SIZE_SCALE.least} to ${LABEL_SIZE_SCALE.most} times its size`,
		);
	}
	const entity = entityOf(session.doc, id);
	setLabelPart(session, entity, LABEL_KEYS.sizeScale, scale === 1 ? undefined : scale);
}

/** Whether two values a label keeps say the very same: plain data, binary geometry among it. */
function sameValue(a: unknown, b: unknown): boolean {
	const plain = (value: unknown) =>
		JSON.stringify(value, (_, part) => (part instanceof Uint8Array ? [...part] : part));
	return plain(a) === plain(b);
}

/**
 * Sets one part of a name's label, or takes it away (`undefined`): one undo step. A part
 * already so adds none. The label is a record of its own in the entity's, so parts set at once
 * by two people both stand.
 */
function setLabelPart(
	session: Session,
	entity: Y.Map<unknown>,
	key: (typeof LABEL_KEYS)[keyof typeof LABEL_KEYS],
	value: unknown,
): void {
	const label = entity.get(ENTITY_KEYS.label);
	const settings = label instanceof Y.Map ? label : undefined;
	const now = settings?.get(key);
	if (value === undefined ? now === undefined : now !== undefined && sameValue(now, value)) return;
	session.doc.transact(() => {
		if (value === undefined) {
			settings?.delete(key);
			return;
		}
		if (settings) {
			settings.set(key, value);
			return;
		}
		const made = new Y.Map<unknown>();
		made.set(key, value);
		entity.set(ENTITY_KEYS.label, made);
	}, session.origin);
}

/**
 * How far a name on open water reaches (DATA_MODEL §4.4), in world meters, or null to let it
 * reach as far as its seed's distance from the shore gives: one undo step. Whether its seed
 * lies on open water is found on every derive: a lake's name reaches its shores. Moving the
 * seed lets the reach be worked out again.
 */
export function setNameReach(
	session: Session,
	{ id, reachM }: { id: string; reachM: number | null },
): void {
	const entity = entityOf(session.doc, id);
	const parsed = LocatorSchema.safeParse(entity.get(ENTITY_KEYS.locator));
	if (entity.get(ENTITY_KEYS.type) !== 'water-body' || parsed.data?.kind !== 'region') {
		throw new InvalidCommandError('Only the name of a body of water reaches over it');
	}
	const { width, height, quantum } = readMeta(session.doc).surface;
	const most = Math.hypot(width, height) * quantum;
	if (reachM !== null && !(Number.isFinite(reachM) && reachM > 0 && reachM <= most)) {
		throw new InvalidCommandError('A name reaches some way across the world');
	}
	const { reachM: _was, ...rest } = parsed.data;
	const locator = reachM === null ? rest : { ...rest, reachM };
	if (sameValue(locator, parsed.data)) return;
	session.doc.transact(() => entity.set(ENTITY_KEYS.locator, locator), session.origin);
}

/** One stroke of a zone. */
export interface ZoneStroke {
	id: string;
	/** Rings in world meters, painted together (nonzero). */
	shape: readonly Ring[];
}

/** A zone's stroke as the document keeps it: ground taken in, or let go (DATA_MODEL §4.3). */
function zoneOp(session: Session, stroke: ZoneStroke, adds: boolean, now: number): PaintOpRecord {
	if (!validId(stroke.id)) throw new InvalidCommandError('Unknown id');
	const { quantum } = readMeta(session.doc).surface;
	return {
		id: stroke.id,
		value: adds ? { in: true } : null,
		geom: encodeRings(strokeRings(stroke.shape), GeometryKind.polygon, quantum),
		// A zone is exactly the ground that was painted: nothing wanders from the stroke.
		corridor: 0,
		roughness: 0,
		by: session.userId,
		editedAt: now,
	};
}

export interface NewZone {
	/** The entity the zone is named by, and the feature that holds its ground. */
	entityId: string;
	featureId: string;
	/** The zone's class, as the world's content pack lists it. */
	classId: string;
	name: string;
	/** The strokes that paint its first ground: one at least. */
	strokes: readonly ZoneStroke[];
	/** Wall-clock time in ms; passed in so commands stay deterministic in tests. */
	now: number;
}

/**
 * Paints a zone and names it (DATA_MODEL §4.3), as one undo step: an area that may lie over
 * anything, another zone included, and changes nothing under it. A zone is nothing but its
 * name and its ground, so the two are made together.
 */
export function paintZone(session: Session, zone: NewZone): void {
	const { doc } = session;
	const { entityId, featureId, classId } = zone;
	if (!validId(entityId) || !validId(featureId)) throw new InvalidCommandError('Unknown id');
	if (entitiesMap(doc).has(entityId)) throw new InvalidCommandError('That name exists already');
	if (featuresMap(doc).has(featureId)) throw new InvalidCommandError('That zone exists already');
	if (!validClass(classId)) throw new InvalidCommandError('Unknown class of zone');
	const named = validName(zone.name);
	if (zone.strokes.length === 0) throw new InvalidCommandError('A zone needs a stroke');
	if (new Set(zone.strokes.map(({ id }) => id)).size !== zone.strokes.length) {
		throw new InvalidCommandError('Each stroke needs an id of its own');
	}
	const records = zone.strokes.map((stroke) => zoneOp(session, stroke, true, zone.now));
	const locator: LocatorRecord = { kind: 'features' };
	doc.transact(() => {
		entitiesMap(doc).set(entityId, newEntity(ZONE, named, locator));
		const ops = new Y.Array<unknown>();
		ops.push(records);
		const feature = new Y.Map<unknown>();
		feature.set(FEATURE_KEYS.kind, ZONE);
		feature.set(FEATURE_KEYS.class, classId);
		feature.set(FEATURE_KEYS.entityId, entityId);
		feature.set(FEATURE_KEYS.ops, ops);
		featuresMap(doc).set(featureId, feature);
	}, session.origin);
}

export interface ZoneChange {
	/** The entity the zone is named by. */
	entityId: string;
	stroke: ZoneStroke;
	/** Whether the stroke's ground joins the zone; otherwise the zone lets it go. */
	adds: boolean;
	now: number;
}

/** Adds ground to a zone, or takes ground from it: one stroke, one undo step. */
export function reshapeZone(session: Session, { entityId, stroke, adds, now }: ZoneChange): void {
	const [ground] = zoneFeatures(session.doc).filter(
		([, feature]) => feature.get(FEATURE_KEYS.entityId) === entityId,
	);
	const ops = ground?.[1].get(FEATURE_KEYS.ops);
	if (!(ops instanceof Y.Array)) throw new InvalidCommandError('No zone has that name');
	const record = zoneOp(session, stroke, adds, now);
	session.doc.transact(() => ops.push([record]), session.origin);
}

/** A territory's stroke as the document keeps it: ground given to a polity, or to no one. */
function territoryOp(
	session: Session,
	stroke: ZoneStroke,
	entityId: string | null,
	now: number,
): PaintOpRecord {
	if (!validId(stroke.id)) throw new InvalidCommandError('Unknown id');
	const { quantum } = readMeta(session.doc).surface;
	return {
		id: stroke.id,
		value: entityId === null ? null : { entityId },
		geom: encodeRings(strokeRings(stroke.shape), GeometryKind.polygon, quantum),
		// A territory is what was painted: its edge moves only onto a watercourse it runs near,
		// which is worked out on every derive and never stored.
		corridor: 0,
		roughness: 0,
		by: session.userId,
		editedAt: now,
	};
}

export interface NewPolity {
	/** The entity the polity is named by: what its strokes are painted for. */
	entityId: string;
	/** The polity's class, as the world's content pack lists it. */
	classId: string;
	name: string;
	/** The color its land is shown in: its number among the realm colors a style has, from 1. */
	color: number;
	/** The strokes that paint its first land: one at least. */
	strokes: readonly ZoneStroke[];
	/** Wall-clock time in ms; passed in so commands stay deterministic in tests. */
	now: number;
}

/**
 * Founds a polity (DATA_MODEL §4.2, §4.4), as one undo step: names it and paints its first
 * land on the political layer, where no two polities hold the same ground, so what is
 * painted for it is taken from whoever held it. How much of that is land, and where its
 * borders run, is found on every derive, not here.
 */
export function paintPolity(session: Session, polity: NewPolity): void {
	const { doc } = session;
	const { entityId, classId, color } = polity;
	if (!validId(entityId)) throw new InvalidCommandError('Unknown id');
	if (entitiesMap(doc).has(entityId)) throw new InvalidCommandError('That name exists already');
	if (!validClass(classId)) throw new InvalidCommandError('Unknown class of polity');
	if (!ColorSchema.safeParse(color).success) throw new InvalidCommandError('Unknown color');
	const named = validName(polity.name);
	if (polity.strokes.length === 0) throw new InvalidCommandError('A polity needs a stroke');
	if (new Set(polity.strokes.map(({ id }) => id)).size !== polity.strokes.length) {
		throw new InvalidCommandError('Each stroke needs an id of its own');
	}
	const records = polity.strokes.map((stroke) =>
		territoryOp(session, stroke, entityId, polity.now),
	);
	const ops = layerOps(doc, 'political');
	const locator: LocatorRecord = { kind: 'territory' };
	doc.transact(() => {
		const entity = newEntity(POLITY, named, locator);
		entity.set(ENTITY_KEYS.subtype, classId);
		entity.set(ENTITY_KEYS.color, color);
		entitiesMap(doc).set(entityId, entity);
		ops.push(records);
	}, session.origin);
}

export interface TerritoryChange {
	/** The polity the stroke's ground goes to, by its entity's id; null for no one. */
	entityId: string | null;
	stroke: ZoneStroke;
	now: number;
}

/**
 * Gives ground to a polity, or to no one: one stroke of the political layer, one undo step.
 * Whoever held that ground holds it no more.
 */
export function paintTerritory(session: Session, { entityId, stroke, now }: TerritoryChange): void {
	const { doc } = session;
	if (entityId !== null) {
		const entity = entitiesMap(doc).get(entityId);
		if (!(entity instanceof Y.Map) || entity.get(ENTITY_KEYS.type) !== POLITY) {
			throw new InvalidCommandError('No polity has that name');
		}
	}
	const record = territoryOp(session, stroke, entityId, now);
	const ops = layerOps(doc, 'political');
	doc.transact(() => ops.push([record]), session.origin);
}

/** What a point feature holds on to, as the document keeps it (DATA_MODEL §4.5). */
function anchorOf(anchor: PointAnchor | undefined): Record<string, string> | undefined {
	if (anchor === undefined) return undefined;
	if (!POINT_ANCHORS.includes(anchor)) throw new InvalidCommandError('Unknown kind of anchor');
	return { [ANCHOR_KEYS.to]: anchor };
}

export interface NewPoint {
	/** The entity the feature is named by, and the feature that keeps where it was put. */
	entityId: string;
	featureId: string;
	/** Whether it is a place people live or another place of note. */
	kind: PointKind;
	/** Its class, as the world's content pack lists it. */
	classId: string;
	name: string;
	/** Where it is put. */
	at: SeedPoint;
	/** What it is put on, if anything: it stands on the nearest of that, found on every derive. */
	anchor?: PointAnchor;
}

/**
 * Puts a settlement or a site on the map and names it (DATA_MODEL §4.3), as one undo step. It
 * is nothing but its name and the point it was put at, so the two are made together. Where
 * it stands, on the watercourse or the shore it was put on, is found on every derive, not
 * here.
 */
export function placePoint(session: Session, point: NewPoint): void {
	const { doc } = session;
	const { entityId, featureId, classId } = point;
	if (!validId(entityId) || !validId(featureId)) throw new InvalidCommandError('Unknown id');
	if (entitiesMap(doc).has(entityId)) throw new InvalidCommandError('That name exists already');
	if (featuresMap(doc).has(featureId)) throw new InvalidCommandError('That feature exists already');
	const kind = pointKind(point.kind);
	if (!kind) throw new InvalidCommandError('Unknown kind of point feature');
	if (!validClass(classId)) throw new InvalidCommandError(`Unknown class of ${kind}`);
	const named = validName(point.name);
	const pos = pointOf(doc, point.at);
	const anchor = anchorOf(point.anchor);
	const locator: LocatorRecord = { kind: 'features' };
	doc.transact(() => {
		entitiesMap(doc).set(entityId, newEntity(kind, named, locator));
		const feature = new Y.Map<unknown>();
		feature.set(FEATURE_KEYS.kind, kind);
		feature.set(FEATURE_KEYS.class, classId);
		feature.set(FEATURE_KEYS.entityId, entityId);
		feature.set(FEATURE_KEYS.pos, pos);
		if (anchor) feature.set(FEATURE_KEYS.anchor, anchor);
		featuresMap(doc).set(featureId, feature);
	}, session.origin);
}

export interface NewPiece {
	entityId: string;
	/** The feature that keeps where it stands. */
	featureId: string;
	/** Its class, as the world's content pack lists it. */
	classId: string;
	name: string;
	at: SeedPoint;
	/** The field of its Details that says whom it belongs to, and the polity it is put down for. */
	belongs?: { field: string; polity: string };
}

/** Stands a piece on the map under a name (PLAN D161): the two are made in one undo step. */
export function placePiece(session: Session, piece: NewPiece): void {
	const { doc } = session;
	const { entityId, featureId, classId, belongs } = piece;
	if (!validId(entityId) || !validId(featureId)) throw new InvalidCommandError('Unknown id');
	if (entitiesMap(doc).has(entityId)) throw new InvalidCommandError('That name exists already');
	if (featuresMap(doc).has(featureId)) throw new InvalidCommandError('That feature exists already');
	if (!validClass(classId)) throw new InvalidCommandError(`Unknown class of ${PIECE}`);
	const named = validName(piece.name);
	const pos = pointOf(doc, piece.at);
	const polityName = belongs && entityName(doc, belongs.polity);
	if (belongs && (!validId(belongs.field) || polityName === undefined)) {
		throw new InvalidCommandError('No polity has that name');
	}
	doc.transact(() => {
		const entity = newEntity(PIECE, named, { kind: 'features' });
		if (belongs) {
			const fields = new Y.Map<unknown>();
			fields.set(belongs.field, { entity: belongs.polity, name: polityName });
			entity.set(ENTITY_KEYS.fields, fields);
		}
		entitiesMap(doc).set(entityId, entity);
		const feature = new Y.Map<unknown>();
		feature.set(FEATURE_KEYS.kind, PIECE);
		feature.set(FEATURE_KEYS.class, classId);
		feature.set(FEATURE_KEYS.entityId, entityId);
		feature.set(FEATURE_KEYS.pos, pos);
		featuresMap(doc).set(featureId, feature);
	}, session.origin);
}

/** Stands a piece somewhere else: one undo step, and none where it stands there already. */
export function movePiece(
	session: Session,
	{ entityId, at }: { entityId: string; at: SeedPoint },
): void {
	const { doc } = session;
	const own = pieceFeatures(doc).find(
		([, feature]) => feature.get(FEATURE_KEYS.entityId) === entityId,
	);
	if (!own) throw new InvalidCommandError(`No ${PIECE} has that name`);
	const [, feature] = own;
	const pos = pointOf(doc, at);
	const now = feature.get(FEATURE_KEYS.pos);
	if (now instanceof Uint8Array && sameBytes(now, pos)) return;
	doc.transact(() => feature.set(FEATURE_KEYS.pos, pos), session.origin);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
	return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/** Sets how the world's pieces are made, as one undo step, and none where they are made so already. */
export function setPieceLook(session: Session, look: string): void {
	if (!isPieceLook(look)) throw new InvalidCommandError('Unknown look of pieces');
	const meta = metaMap(session.doc);
	if ((meta.get(META_KEYS.pieceLook) ?? DEFAULT_PIECE_LOOK) === look) return;
	session.doc.transact(() => meta.set(META_KEYS.pieceLook, look), session.origin);
}

export interface PointMove {
	/** The entity the feature is named by. */
	entityId: string;
	/** Where it is put now. */
	at: SeedPoint;
	/** What it is put on there, if anything. */
	anchor?: PointAnchor;
}

/** Puts a settlement or a site somewhere else, on something else or on nothing: one undo step. */
export function movePoint(session: Session, { entityId, at, anchor }: PointMove): void {
	const { doc } = session;
	const [own] = pointFeatures(doc).filter(
		([, feature]) => feature.get(FEATURE_KEYS.entityId) === entityId,
	);
	if (!own) throw new InvalidCommandError('No settlement or site has that name');
	const [, feature] = own;
	const pos = pointOf(doc, at);
	const held = anchorOf(anchor);
	doc.transact(() => {
		feature.set(FEATURE_KEYS.pos, pos);
		if (held) feature.set(FEATURE_KEYS.anchor, held);
		else feature.delete(FEATURE_KEYS.anchor);
	}, session.origin);
}

/** A line needs two points to run between. */
const MIN_PATH_POINTS = 2;

export interface NewRoute {
	/** The feature that keeps the route. */
	featureId: string;
	/** Its class, as the world's content pack lists it: what its way is found by. */
	classId: string;
	/** The stroke it was drawn with: x, y pairs in world meters, from one end to the other. */
	path: Float64Array;
	/** How far from the stroke its way may run. */
	corridorM: number;
	/**
	 * What it was drawn from and to: a settlement or a site, by the id of the entity it is
	 * named by, or another route, by its feature's id. That end is then wherever the
	 * settlement stands, or on that route's way where it runs nearest.
	 */
	from?: RouteEnd;
	to?: RouteEnd;
}

/** Whether a point lies inside the world's edges. */
function insideWorld(surface: Surface, x: number, y: number): boolean {
	const edges = worldEdges(surface);
	return (
		Number.isFinite(x) &&
		Number.isFinite(y) &&
		x >= edges.minX &&
		x <= edges.maxX &&
		y >= edges.minY &&
		y <= edges.maxY
	);
}

/**
 * What an end of a route holds on to, as the document keeps it (DATA_MODEL §4.5): the feature
 * of a settlement or a site, or of another route.
 */
function endOf(doc: Y.Doc, end: RouteEnd | undefined): Record<string, string> | undefined {
	if (end === undefined) return undefined;
	if ('point' in end) {
		const [held] = pointFeatures(doc).filter(
			([, feature]) => feature.get(FEATURE_KEYS.entityId) === end.point,
		);
		if (!held) throw new InvalidCommandError('No settlement or site has that name');
		return { [ANCHOR_KEYS.to]: FEATURE_ANCHOR, [ANCHOR_KEYS.featureId]: held[0] };
	}
	const route = featuresMap(doc).get(end.route);
	if (!(route instanceof Y.Map) || route.get(FEATURE_KEYS.kind) !== ROUTE) {
		throw new InvalidCommandError('There is no such route to draw from or to');
	}
	return { [ANCHOR_KEYS.to]: FEATURE_ANCHOR, [ANCHOR_KEYS.featureId]: end.route };
}

/**
 * Draws a route (DATA_MODEL §4.3): one undo step. What is kept is the stroke and what its
 * ends were drawn from and to; the way it takes is found on every derive, not here. A route
 * runs from one place to another: its stroke ends somewhere other than where it began, and
 * its ends hold on to two different things, if to any. It needs no name, so nothing names it.
 */
export function drawRoute(session: Session, route: NewRoute): void {
	const { doc } = session;
	const { featureId, classId, path, corridorM } = route;
	if (!validId(featureId)) throw new InvalidCommandError('Unknown id');
	if (featuresMap(doc).has(featureId)) throw new InvalidCommandError('That feature exists already');
	if (!validClass(classId)) throw new InvalidCommandError('Unknown class of route');
	const points = path.length / 2;
	if (!Number.isInteger(points) || points < MIN_PATH_POINTS || points > MAX_PATH_POINTS) {
		throw new InvalidCommandError(
			`A route is drawn through ${MIN_PATH_POINTS} to ${MAX_PATH_POINTS} points`,
		);
	}
	if (!Number.isFinite(corridorM) || corridorM < 0) {
		throw new InvalidCommandError('Corridor must be a non-negative distance');
	}
	const { surface } = readMeta(doc);
	const { quantum } = surface;
	for (let k = 0; k < path.length; k += 2) {
		if (!insideWorld(surface, path[k] ?? Number.NaN, path[k + 1] ?? Number.NaN)) {
			throw new InvalidCommandError('A route is drawn inside the world');
		}
	}
	const unit = (meters: number | undefined) => Math.round((meters ?? 0) / quantum);
	if (unit(path[0]) === unit(path.at(-2)) && unit(path[1]) === unit(path.at(-1))) {
		throw new InvalidCommandError('A route runs from one place to another');
	}
	const start = endOf(doc, route.from);
	const end = endOf(doc, route.to);
	// Two ends on one settlement would both lie where it stands; on one route they may lie apart.
	const onePoint =
		route.from !== undefined &&
		'point' in route.from &&
		start?.[ANCHOR_KEYS.featureId] === end?.[ANCHOR_KEYS.featureId];
	if (onePoint) throw new InvalidCommandError('A route runs from one place to another');
	const stroke = {
		points: encodeRings([path], GeometryKind.path, quantum),
		corridor: Math.round(corridorM / quantum),
	};
	doc.transact(() => {
		const feature = new Y.Map<unknown>();
		feature.set(FEATURE_KEYS.kind, ROUTE);
		feature.set(FEATURE_KEYS.class, classId);
		feature.set(FEATURE_KEYS.path, stroke);
		if (start) feature.set(FEATURE_KEYS.start, start);
		if (end) feature.set(FEATURE_KEYS.end, end);
		featuresMap(doc).set(featureId, feature);
	}, session.origin);
}

export interface RouteBends {
	featureId: string;
	/** The points its way must pass, x, y pairs in world meters in order along it; none to find it from its stroke alone. */
	vias: Float64Array;
}

/**
 * Sets the points a route's way must pass, where its bends were dragged (D10): one undo step,
 * and none where they are as they were. They are a key of the route's own, so a bend dragged
 * here and a name given to the route elsewhere both stand.
 */
export function setRouteBends(session: Session, { featureId, vias }: RouteBends): void {
	const { doc } = session;
	const feature = featuresMap(doc).get(featureId);
	if (!(feature instanceof Y.Map) || feature.get(FEATURE_KEYS.kind) !== ROUTE) {
		throw new InvalidCommandError('There is no such route');
	}
	const count = vias.length / 2;
	if (!Number.isInteger(count) || count > MAX_ROUTE_BENDS) {
		throw new InvalidCommandError(`A route has ${MAX_ROUTE_BENDS} bends at most`);
	}
	const { surface } = readMeta(doc);
	for (let k = 0; k < vias.length; k += 2) {
		if (!insideWorld(surface, vias[k] ?? Number.NaN, vias[k + 1] ?? Number.NaN)) {
			throw new InvalidCommandError('A bend is dragged inside the world');
		}
	}
	const encoded = count > 0 ? encodeRings([vias], GeometryKind.path, surface.quantum) : undefined;
	const current = feature.get(FEATURE_KEYS.vias);
	const same =
		encoded === undefined
			? current === undefined
			: current instanceof Uint8Array &&
				current.length === encoded.length &&
				current.every((byte, k) => byte === encoded[k]);
	if (same) return;
	doc.transact(() => {
		if (encoded === undefined) feature.delete(FEATURE_KEYS.vias);
		else feature.set(FEATURE_KEYS.vias, encoded);
	}, session.origin);
}

/**
 * Makes a route one of another class, a trail of a road: one undo step, and none where it is of
 * that class already. Its stroke, its bends, its ends and its name stay.
 */
export function setRouteClass(
	session: Session,
	{ featureId, classId }: { featureId: string; classId: string },
): void {
	const { doc } = session;
	const feature = featuresMap(doc).get(featureId);
	if (!(feature instanceof Y.Map) || feature.get(FEATURE_KEYS.kind) !== ROUTE) {
		throw new InvalidCommandError('There is no such route');
	}
	if (!validClass(classId)) throw new InvalidCommandError('Unknown class of route');
	if (feature.get(FEATURE_KEYS.class) === classId) return;
	doc.transact(() => feature.set(FEATURE_KEYS.class, classId), session.origin);
}

/** What a named place or route is: its kind of feature, and its class as the content pack lists it. */
export interface FeatureClass {
	kind: PointKind | typeof ROUTE | typeof PIECE;
	classId: string;
}

/**
 * Checks a change of class for a named place or route, such as a village that becomes a town, and
 * returns what writes it inside a transaction. Returns nothing where it is of that class already.
 * Its name, its place on the map, its Details and any roads that lead to it stay as they are.
 */
export function classChange(
	doc: Y.Doc,
	entityId: string,
	{ kind, classId }: FeatureClass,
): (() => void) | undefined {
	if (!validClass(classId)) throw new InvalidCommandError(`Unknown class of ${kind}`);
	const named = ([, feature]: [string, Y.Map<unknown>]) =>
		feature.get(FEATURE_KEYS.entityId) === entityId;
	const features = { [ROUTE]: routeFeatures, [PIECE]: pieceFeatures };
	const own = (kind in features ? features[kind as keyof typeof features] : pointFeatures)(
		doc,
	).find(named);
	if (!own) throw new InvalidCommandError(`No ${kind} has that name`);
	const [, feature] = own;
	const same =
		feature.get(FEATURE_KEYS.class) === classId && feature.get(FEATURE_KEYS.kind) === kind;
	if (same) return undefined;
	const entity = entityOf(doc, entityId);
	// The type and the kind are written even where only the class changes. When two people change
	// one place at once, all three keys then come from the same person and agree with each other.
	return () => {
		feature.set(FEATURE_KEYS.class, classId);
		feature.set(FEATURE_KEYS.kind, kind);
		entity.set(ENTITY_KEYS.type, kind);
	};
}

/**
 * Takes a route off the map: one undo step. Its bridges go with it, being nothing kept, and
 * its name, which names nothing else.
 */
export function removeRoute(session: Session, featureId: string): void {
	const { doc } = session;
	const feature = featuresMap(doc).get(featureId);
	if (!(feature instanceof Y.Map) || feature.get(FEATURE_KEYS.kind) !== ROUTE) {
		throw new InvalidCommandError('There is no such route to remove');
	}
	const entityId = feature.get(FEATURE_KEYS.entityId);
	const named = typeof entityId === 'string' && namesRoute(doc, entityId) ? entityId : undefined;
	doc.transact(() => {
		featuresMap(doc).delete(featureId);
		if (named !== undefined) letGo(doc, named);
	}, session.origin);
}

/** Whether an entity of the document is a road's name. */
function namesRoute(doc: Y.Doc, entityId: string): boolean {
	const entity = entitiesMap(doc).get(entityId);
	return entity instanceof Y.Map && entity.get(ENTITY_KEYS.type) === ROUTE;
}

export interface RouteName {
	/** The route named, by its feature's id. */
	featureId: string;
	/** The entity made to name it. */
	entityId: string;
	name: string;
}

/**
 * Names a road by pointing at it (DATA_MODEL §4.3): an entity of its own that the route's
 * record points at, made with the link in one undo step. A road that has a name is renamed
 * by its entity, not named again.
 */
export function nameRoute(session: Session, { featureId, entityId, name }: RouteName): void {
	const { doc } = session;
	if (!validId(entityId)) throw new InvalidCommandError('Unknown id');
	if (entitiesMap(doc).has(entityId)) throw new InvalidCommandError('That name exists already');
	const feature = featuresMap(doc).get(featureId);
	if (!(feature instanceof Y.Map) || feature.get(FEATURE_KEYS.kind) !== ROUTE) {
		throw new InvalidCommandError('There is no such route to name');
	}
	const own = feature.get(FEATURE_KEYS.entityId);
	if (typeof own === 'string' && namesRoute(doc, own)) {
		throw new InvalidCommandError('That road has a name: rename it');
	}
	const named = validName(name);
	const locator: LocatorRecord = { kind: 'features' };
	doc.transact(() => {
		entitiesMap(doc).set(entityId, newEntity(ROUTE, named, locator));
		feature.set(FEATURE_KEYS.entityId, entityId);
	}, session.origin);
}

/** A change to one peak (DATA_MODEL §4.6): the peak, by the id of the scatter point it stands at. */
export interface PeakChange {
	peakId: string;
	/** When the change was made, as the session's clock says. */
	now: number;
}

/** A peak's id, or an error saying it names no peak. */
function peakIdOf(peakId: string): string {
	if (!PeakIdSchema.safeParse(peakId).success) throw new InvalidCommandError('Unknown peak');
	return peakId;
}

/**
 * Sets one part of a peak's patch, or takes it away (`undefined`): one undo step. A part
 * already so adds none.
 */
function setPeakPart(
	session: Session,
	{ peakId, now }: PeakChange,
	part: PeakPart,
	value: unknown,
): void {
	const key = peakPatchKey(peakIdOf(peakId), part);
	const patches = patchesMap(session.doc);
	const held = PatchSchema.safeParse(patches.get(key));
	if (value === undefined ? !patches.has(key) : held.success && sameValue(held.data.value, value)) {
		return;
	}
	session.doc.transact(() => {
		if (value === undefined) {
			patches.delete(key);
			return;
		}
		const record: PatchRecord = {
			target: `${PEAK_TARGET}${peakId}`,
			action: part,
			value,
			by: session.userId,
			editedAt: now,
		};
		patches.set(key, record);
	}, session.origin);
}

/** Takes a peak off the map (DATA_MODEL §4.6), or puts it back: one undo step. */
export function removePeak(
	session: Session,
	{ removed, ...change }: PeakChange & { removed: boolean },
): void {
	setPeakPart(session, change, PEAK_PARTS.removed, removed ? true : undefined);
}

/**
 * Moves a peak (DATA_MODEL §4.6) this far from where the terrain makes it, in world meters,
 * kept in whole world units: one undo step. No distance puts it back.
 */
export function movePeak(
	session: Session,
	{ offsetM, ...change }: PeakChange & { offsetM: { x: number; y: number } },
): void {
	if (!PeakOffsetSchema.safeParse(offsetM).success) {
		throw new InvalidCommandError('A peak is moved a finite distance');
	}
	const { quantum } = readMeta(session.doc).surface;
	const kept = {
		x: Math.round(offsetM.x / quantum) * quantum + 0,
		y: Math.round(offsetM.y / quantum) * quantum + 0,
	};
	setPeakPart(session, change, PEAK_PARTS.offset, kept.x === 0 && kept.y === 0 ? undefined : kept);
}

/**
 * Sets a peak larger or smaller than its place makes it (DATA_MODEL §4.6), its slopes' reach
 * and its height alike: one undo step. A share of one lets the terrain's own size stand.
 */
export function resizePeak(
	session: Session,
	{ scale, ...change }: PeakChange & { scale: number },
): void {
	if (!PeakScaleSchema.safeParse(scale).success) {
		throw new InvalidCommandError(
			`A peak is made ${PEAK_SCALE.least} to ${PEAK_SCALE.most} times its size`,
		);
	}
	setPeakPart(session, change, PEAK_PARTS.scale, scale === 1 ? undefined : scale);
}

/**
 * Makes a peak in a shape of its own instead of the terrain's (DATA_MODEL §4.6), a volcano say,
 * by the id the engine registers it under; or in the terrain's own again: one undo step.
 */
export function shapePeak(
	session: Session,
	{ shape, ...change }: PeakChange & { shape: string | null },
): void {
	if (shape !== null && !Object.hasOwn(PEAK_SHAPES, shape)) {
		throw new InvalidCommandError('There is no such shape for a peak');
	}
	setPeakPart(session, change, PEAK_PARTS.shape, shape ?? undefined);
}

/** Lets a peak be as the terrain makes it again, every part of its patch taken away: one undo step. */
export function resetPeak(session: Session, { peakId }: { peakId: string }): void {
	const patches = patchesMap(session.doc);
	const keys = Object.values(PEAK_PARTS)
		.map((part) => peakPatchKey(peakIdOf(peakId), part))
		.filter((key) => patches.has(key));
	if (keys.length === 0) return;
	session.doc.transact(() => {
		for (const key of keys) patches.delete(key);
	}, session.origin);
}
