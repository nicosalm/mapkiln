// The only way to change a world (D25). Each command validates its input and applies exactly
// one transaction tagged with the session's origin, so one gesture is one undo step for its
// author only.
import { NAMED_TYPES, type NamedType, type SurfaceValue } from '@map/engine';
import type { Ring } from '@map/scene';
import * as Y from 'yjs';
import { encodeRings, GeometryKind } from './geometry';
import {
	type LocatorRecord,
	MAX_NAME_LENGTH,
	MAX_ROUGHNESS,
	type PaintLayerRole,
	type PaintOpRecord,
	SettingIdSchema,
	SettingValueSchema,
	StyleRefSchema,
} from './schema';
import {
	ENTITY_KEYS,
	entitiesMap,
	layerOps,
	META_KEYS,
	metaMap,
	REGION_LAYERS,
	ROOT,
	readMeta,
	settingsMap,
} from './world';

const MIN_RING_COORDINATES = 6;
/** Room for the longest class ids packs use, with margin. */
const MAX_CLASS_ID_LENGTH = 64;
/** Room for the ids commands are given, with margin. */
const MAX_ID_LENGTH = 64;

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
		[
			doc.getMap(ROOT.paint),
			doc.getMap(ROOT.features),
			doc.getMap(ROOT.entities),
			settingsMap(doc),
			// Only what a session's own commands write here is undone: the style, never the schema.
			metaMap(doc),
		],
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

function validTarget(target: PaintTarget): boolean {
	if (target.layer === 'surface') return target.value === 'land' || target.value === 'water';
	return (
		target.value === null ||
		(typeof target.value === 'string' &&
			target.value.length > 0 &&
			target.value.length <= MAX_CLASS_ID_LENGTH)
	);
}

export function paintStroke(session: Session, stroke: PaintStroke): void {
	const rings = stroke.shape.filter((ring) => ring.length >= MIN_RING_COORDINATES);
	if (rings.length === 0) throw new InvalidCommandError('A stroke needs at least one ring');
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

/** A point on the ground, in world meters. */
export interface SeedPoint {
	x: number;
	y: number;
}

function validName(name: string): string {
	const trimmed = name.trim();
	if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH) {
		throw new InvalidCommandError(`A name is 1 to ${MAX_NAME_LENGTH} characters`);
	}
	return trimmed;
}

function namedType(type: unknown): NamedType {
	const known = NAMED_TYPES.find((candidate) => candidate === type);
	if (!known) throw new InvalidCommandError('Unknown kind of thing to name');
	return known;
}

/** A seed as the document keeps it: where its type's geometry comes from (DATA_MODEL §4.4). */
function locatorOf(doc: Y.Doc, type: NamedType, { x, y }: SeedPoint): LocatorRecord {
	const { width, height, quantum } = readMeta(doc).surface;
	const inside =
		Number.isFinite(x) &&
		Number.isFinite(y) &&
		Math.abs(x) <= (width / 2) * quantum &&
		Math.abs(y) <= (height / 2) * quantum;
	if (!inside) throw new InvalidCommandError('A name holds on to a point inside the world');
	const seed = encodeRings([Float64Array.of(x, y)], GeometryKind.point, quantum);
	const layerId = REGION_LAYERS[type];
	return layerId ? { kind: 'region', layerId, seed } : { kind: 'course', seed };
}

function entityOf(doc: Y.Doc, id: string): Y.Map<unknown> {
	const entity = entitiesMap(doc).get(id);
	if (!(entity instanceof Y.Map)) throw new InvalidCommandError('Nothing has that name to change');
	return entity;
}

export interface NewName {
	id: string;
	type: NamedType;
	/** The point that says which thing of its type is meant. */
	seed: SeedPoint;
	name: string;
}

/**
 * Names a thing by pointing at it (DATA_MODEL §4.4): a new entity whose seed lies in the
 * thing. Whether anything of that type stands there is found on every derive, not here.
 */
export function nameThing(session: Session, { id, type, seed, name }: NewName): void {
	if (id.length === 0 || id.length > MAX_ID_LENGTH) throw new InvalidCommandError('Unknown id');
	const entities = entitiesMap(session.doc);
	if (entities.has(id)) throw new InvalidCommandError('That name exists already');
	const named = validName(name);
	const known = namedType(type);
	const locator = locatorOf(session.doc, known, seed);
	session.doc.transact(() => {
		const entity = new Y.Map<unknown>();
		entity.set(ENTITY_KEYS.type, known);
		entity.set(ENTITY_KEYS.name, named);
		entity.set(ENTITY_KEYS.locator, locator);
		entities.set(id, entity);
	}, session.origin);
}

/** Gives an entity another name. The name it has already adds no undo step. */
export function renameEntity(session: Session, { id, name }: { id: string; name: string }): void {
	const entity = entityOf(session.doc, id);
	const named = validName(name);
	if (entity.get(ENTITY_KEYS.name) === named) return;
	session.doc.transact(() => entity.set(ENTITY_KEYS.name, named), session.origin);
}

/** Points an entity's name at another place: its seed moves, its type stays. */
export function moveSeed(session: Session, { id, seed }: { id: string; seed: SeedPoint }): void {
	const entity = entityOf(session.doc, id);
	const locator = locatorOf(session.doc, namedType(entity.get(ENTITY_KEYS.type)), seed);
	session.doc.transact(() => entity.set(ENTITY_KEYS.locator, locator), session.origin);
}

/** Takes a name off the map: the entity goes, the thing it named stays. */
export function removeEntity(session: Session, id: string): void {
	entityOf(session.doc, id);
	session.doc.transact(() => entitiesMap(session.doc).delete(id), session.origin);
}
