// Tolerant reads: each record is validated on its own. A bad record (from a buggy or
// malicious client) is quarantined and reported, never allowed to break the editor.
import {
	type AreaOp,
	DEFAULT_PIECE_LOOK,
	isPieceLook,
	type LabelOverride,
	type LabelOverrides,
	type NamedType,
	type NameHeld,
	type PeakPatch,
	type PeakPatches,
	PIECE,
	type PieceLook,
	type PieceTone,
	POINT_ANCHORS,
	type PointFeature,
	type PointKind,
	type Polity,
	type RouteEnd,
	type RouteFeature,
	SEEDED_TYPES,
	type SheetPart,
	type SurfaceOp,
	type WorldLayers,
	type Zone,
} from '@map/engine';
import type { Ring } from '@map/scene';
import { DEFAULT_TYPEFACE, isTypeface, type Typeface } from '@map/text';
import * as Y from 'yjs';
import { z } from 'zod';
import { type CustomField, type FieldValue, readCustomFields, readFieldValues } from './details';
import { decodeRings, GeometryKind } from './geometry';
import { KeptRead } from './kept-read';
import {
	AnchorSchema,
	ColorSchema,
	type DescriptionPart,
	DescriptionPartSchema,
	EntitySchema,
	FeatureAnchorSchema,
	FeatureSchema,
	type Flag,
	FlagSchema,
	LabelHiddenSchema,
	LabelPlacementSchema,
	LabelSchema,
	LabelSizeScaleSchema,
	MAX_ROUTE_BENDS,
	type PaintLayerRole,
	PaintOpSchema,
	PaintValueSchemas,
	PatchSchema,
	PeakIdSchema,
	PeakOffsetSchema,
	PeakScaleSchema,
	PeakShapeSchema,
	PieceFeatureSchema,
	PieceToneSchema,
	PlacedAtSchema,
	PlacedOffSchema,
	PlacedRoundSchema,
	PointFeatureSchema,
	RouteFeatureSchema,
	RouteNameSchema,
	SettingIdSchema,
	SettingValueSchema,
	SubtypeSchema,
	ZoneValueSchema,
} from './schema';
import {
	ENTITY_KEYS,
	entitiesMap,
	FEATURE_KEYS,
	featuresMap,
	fieldDefsMap,
	layerOps,
	metaMap,
	PEAK_PARTS,
	PEAK_TARGET,
	type PeakPart,
	POLITY,
	patchesMap,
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

export interface Quarantined {
	where: string;
	reason: string;
}

/** A named thing. */
export interface NamedEntity {
	id: string;
	type: NamedType;
	name: string;
	/**
	 * Where it holds on to the map, in world meters: its seed, or for a zone or a polity where
	 * its name was put by hand; one left to itself has the middle of what was painted for it,
	 * which stands in until a scene says where its name stands. For a settlement or a site,
	 * where it was put.
	 */
	x: number;
	y: number;
	/** For a name on open water, how far it was set to reach, in world meters. */
	reachM?: number;
	/** What the world says of it in words of its own, which may mention other named things. */
	description?: DescriptionPart[];
	/** What its Details says beside its description, by field id (PLAN D139). */
	fields?: Record<string, FieldValue>;
}

export interface WorldRead {
	layers: WorldLayers;
	/** The zones painted over the map, by the id of their record, each under its entity's id. */
	zones: Zone[];
	/** The polities there are, by id: what the political layer's strokes are painted for. */
	polities: Polity[];
	/** The flag of each polity that has one, by its entity's id (PLAN D160). */
	flags: Record<string, Flag>;
	/** The settlements and sites put on the map, by the id of the entity each is named by. */
	points: PointFeature[];
	/** The pieces that stand on the map, by the id of the entity each is named by (PLAN D161). */
	pieces: PieceRead[];
	/** How the world has its pieces made: one this app lacks reads as the default. */
	pieceLook: PieceLook;
	/** The routes drawn on the map, by id, each as the stroke it was drawn with. */
	routes: RouteFeature[];
	/** Everything named, by id, so every client lists them alike. */
	entities: NamedEntity[];
	/** The fields the world defines for itself, beside those its pack offers (PLAN D139). */
	customFields: CustomField[];
	/** The style the world asks to be drawn in: a reference, which may name one this app lacks. */
	style: string;
	/** The typeface its names are set in: one this app lacks reads as the default. */
	typeface: Typeface;
	/** What is shown on the sheet a print is laid on (PLAN M6): nothing where the world says nothing. */
	sheet: SheetPart[];
	/** What the world says of itself in words of its own, which may mention named things (PLAN D164). */
	description?: DescriptionPart[];
	/** What the world has tuned for itself: setting id to value. */
	settings: Record<string, number>;
	/**
	 * What each name's label says beside its style, by its entity's id, for those that say
	 * anything: hidden, sized, or put by hand. Where a zone's or a polity's name was put is its
	 * own `stand`.
	 */
	labels: LabelOverrides;
	/** What the world says of its peaks beside what the terrain makes of them, by peak id. */
	peaks: PeakPatches;
	quarantined: Quarantined[];
}

/** A piece as its records keep it. Which polity it belongs to is a field of its Details. */
export interface PieceRead {
	id: string;
	classId: string;
	x: number;
	y: number;
	/** What it is made in while it belongs to no polity, where that is not its class's own. */
	tone?: PieceTone;
}

interface DecodedOp {
	id: string;
	value: unknown;
	shape: Ring[];
	corridorM: number;
	roughness: number;
}

/** What a stroke's record read as: the stroke, or why it could not be read, with its id where that could. */
interface StrokeRead {
	id?: string;
	op?: DecodedOp;
	reason?: string;
	/** What it was read by. */
	values: z.ZodType;
	quantum: number;
}

/** What each stroke read as. The record of a stroke never changes, so it is read once. */
const strokesRead = new WeakMap<object, StrokeRead>();

function readStroke(raw: unknown, values: z.ZodType, quantum: number): StrokeRead {
	const read = { values, quantum };
	const parsed = PaintOpSchema.safeParse(raw);
	if (!parsed.success) return { ...read, reason: issuesOf(parsed.error) };
	const value = values.safeParse(parsed.data.value);
	if (!value.success) return { ...read, reason: issuesOf(value.error) };
	const { id, geom, corridor, roughness } = parsed.data;
	try {
		const { rings: shape } = decodeRings(geom, quantum);
		const op = { id, value: value.data, shape, corridorM: corridor * quantum, roughness };
		return { ...read, id, op };
	} catch (error) {
		return { ...read, id, reason: error instanceof Error ? error.message : String(error) };
	}
}

function strokeOf(raw: unknown, values: z.ZodType, quantum: number): StrokeRead {
	// Only a plain record stands still: a shared type in its place can change where it lies.
	if (typeof raw !== 'object' || raw === null || raw instanceof Y.AbstractType) {
		return readStroke(raw, values, quantum);
	}
	let read = strokesRead.get(raw);
	if (read?.values !== values || read.quantum !== quantum) {
		read = readStroke(raw, values, quantum);
		strokesRead.set(raw, read);
	}
	return read;
}

/** The strokes of an op log, each validated on its own; `values` says what a stroke may paint. */
function readOps(
	log: Y.Array<unknown>,
	at: string,
	values: z.ZodType,
	quantum: number,
	quarantined: Quarantined[],
): DecodedOp[] {
	const ops: DecodedOp[] = [];
	const seen = new Set<string>();
	log.forEach((raw, index) => {
		const { id, op, reason = '' } = strokeOf(raw, values, quantum);
		// A stroke is its id: clients that add the same one at once (a migration) add it once.
		if (id !== undefined) {
			if (seen.has(id)) return;
			seen.add(id);
		}
		if (op) ops.push(op);
		else quarantined.push({ where: `${at}/ops/${index}`, reason });
	});
	return ops;
}

function readLayer(
	doc: Y.Doc,
	role: PaintLayerRole,
	quantum: number,
	quarantined: Quarantined[],
): DecodedOp[] {
	return readOps(
		layerOps(doc, role),
		`paint/${role}`,
		PaintValueSchemas[role],
		quantum,
		quarantined,
	);
}

function classOf(value: unknown, key: 'relief' | 'cover'): string | null {
	return value === null ? null : String((value as Record<string, unknown>)[key]);
}

/** What each part of a peak's patch reads as, where its value is one it may have. */
const PEAK_PART_VALUES: Record<PeakPart, (value: unknown) => PeakPatch | undefined> = {
	[PEAK_PARTS.removed]: (value) => (value === true ? { removed: true } : undefined),
	[PEAK_PARTS.offset]: (value) => {
		const parsed = PeakOffsetSchema.safeParse(value);
		return parsed.success ? { offsetM: { x: parsed.data.x, y: parsed.data.y } } : undefined;
	},
	[PEAK_PARTS.scale]: (value) => {
		const parsed = PeakScaleSchema.safeParse(value);
		return parsed.success ? { scale: parsed.data } : undefined;
	},
	[PEAK_PARTS.shape]: (value) => {
		const parsed = PeakShapeSchema.safeParse(value);
		return parsed.success ? { shape: parsed.data } : undefined;
	},
};

/**
 * The peaks' patches (DATA_MODEL §4.6), by peak id, each part read on its own. A patch of
 * something else, or a part this app does not know, is kept and passed by.
 */
function readPeakPatches(doc: Y.Doc, quarantined: Quarantined[]): PeakPatches {
	const peaks: Record<string, PeakPatch> = {};
	patchesMap(doc).forEach((raw, key) => {
		const where = `patches/${key}`;
		const record = PatchSchema.safeParse(raw);
		if (!record.success) {
			quarantined.push({
				where,
				reason: record.error.issues.map((issue) => issue.message).join('; '),
			});
			return;
		}
		const { target, action, value } = record.data;
		if (!target.startsWith(PEAK_TARGET) || !Object.hasOwn(PEAK_PART_VALUES, action)) return;
		const peakId = target.slice(PEAK_TARGET.length);
		const part = PEAK_PART_VALUES[action as PeakPart](value);
		if (!PeakIdSchema.safeParse(peakId).success || !part) {
			quarantined.push({ where, reason: 'Not a part of a peak’s patch' });
			return;
		}
		peaks[peakId] = { ...peaks[peakId], ...part };
	});
	return peaks;
}

function readSettings(doc: Y.Doc, quarantined: Quarantined[]): Record<string, number> {
	const settings: Record<string, number> = {};
	settingsMap(doc).forEach((raw, id) => {
		const value = SettingValueSchema.safeParse(raw);
		if (SettingIdSchema.safeParse(id).success && value.success) settings[id] = value.data;
		else quarantined.push({ where: `settings/${id}`, reason: 'Expected a finite number' });
	});
	return settings;
}

/** The name a zone was painted for, and where that name was put by hand, if it was. */
interface ZoneName {
	name: string;
	stand?: { x: number; y: number };
}

/** A polity as its entity says it: its name, its class and color, and where its name was put. */
interface PolityName extends ZoneName {
	classId: string;
	color: number;
}

/** The color a polity is read with when its own has gone wrong: the first a style has. */
const FALLBACK_COLOR = 1;

/**
 * What is named: the entities a seed holds on by, the names zones were painted for, and the
 * polities.
 */
interface Named {
	seeded: NamedEntity[];
	/** The name of each entity that names a zone, by its id. */
	zoneNames: Map<string, ZoneName>;
	/** Each polity, by its entity's id. */
	polityNames: Map<string, PolityName>;
	/** The name of each entity that names a point feature, by its id, with the kind it names. */
	pointNames: Map<string, PointName>;
	/** The name of each entity that names a route, by its id. */
	routeNames: Map<string, string>;
	/** The name of each entity that names a piece, by its id, with the tone it was given. */
	pieceNames: Map<string, PieceName>;
	/** What each name's label says to the engine, for those that say anything. */
	labels: Record<string, LabelOverride>;
}

interface PieceName {
	name: string;
	tone?: PieceTone;
}

/** The name a settlement or a site was put on the map for. */
interface PointName {
	name: string;
	kind: PointKind;
}

/** The one point a record keeps, in world meters. */
function readPoint(encoded: Uint8Array, quantum: number): { x: number; y: number } {
	const { kind, rings } = decodeRings(encoded, quantum);
	const [point] = rings;
	if (kind !== GeometryKind.point || rings.length !== 1 || point?.length !== 2) {
		throw new Error('Expected one point');
	}
	return { x: point[0] ?? 0, y: point[1] ?? 0 };
}

/** What a name's label says (DATA_MODEL §4.7), each part as it was read. */
interface LabelRead {
	/** A point it was put at: on a zone's or a polity's ground, or on a river's or a road's line. */
	at?: { x: number; y: number };
	/** Where round its mark a settlement's or a site's name was put. */
	beside?: NameHeld;
	hidden?: true;
	sizeScale?: number;
}

/**
 * What a name's label says. A label gone wrong is quarantined by itself, and so is each part of
 * it: the name stands as one left to itself in what went wrong, and keeps the rest.
 */
function readLabel(
	label: unknown,
	where: string,
	quantum: number,
	quarantined: Quarantined[],
): LabelRead {
	if (label === undefined) return {};
	const at = `${where}/label`;
	const parsed = LabelSchema.safeParse(label);
	if (!parsed.success) {
		quarantined.push({ where: at, reason: issuesOf(parsed.error) });
		return {};
	}
	const read: LabelRead = {};
	const part = <T>(key: string, schema: z.ZodType<T>, use: (value: T) => void) => {
		const raw = parsed.data[key];
		if (raw === undefined) return;
		const value = schema.safeParse(raw);
		try {
			if (!value.success) throw new Error(issuesOf(value.error));
			use(value.data);
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			quarantined.push({ where: `${at}/${key}`, reason });
		}
	};
	part('placement', LabelPlacementSchema, (placement) => {
		const at = PlacedAtSchema.safeParse(placement);
		const round = PlacedRoundSchema.safeParse(placement);
		const off = PlacedOffSchema.safeParse(placement);
		if (at.success) read.at = readPoint(at.data.manual.pos, quantum);
		else if (round.success) read.beside = { place: round.data.manual.place };
		else if (off.success) {
			const { x, y } = off.data.manual.offsetMm;
			read.beside = { offsetMm: { x, y } };
		}
	});
	part('hidden', LabelHiddenSchema, () => {
		read.hidden = true;
	});
	part('sizeScale', LabelSizeScaleSchema, (scale) => {
		read.sizeScale = scale;
	});
	return read;
}

function issuesOf(error: z.ZodError): string {
	return error.issues.map(({ message }) => message).join('; ');
}

/** What a label says to the engine of a name of this type: where it was put, if a name of that type is put so. */
function overrideOf(type: unknown, read: LabelRead): LabelOverride | undefined {
	const held: NameHeld | undefined = pointKind(type)
		? read.beside
		: (type === ROUTE || type === 'watercourse') && read.at
			? { at: read.at }
			: undefined;
	const override: LabelOverride = {
		...(read.hidden ? { hidden: true } : {}),
		...(read.sizeScale === undefined ? {} : { sizeScale: read.sizeScale }),
		...(held ? { held } : {}),
	};
	return Object.keys(override).length > 0 ? override : undefined;
}

/** How far a name on open water was set to reach, if it was: a reach gone wrong costs it only that. */
const ReachSchema = z.number().positive();

/**
 * A named thing's description as its record keeps it: the runs of it this app knows, each with
 * only the fields it reads. A description gone wrong reads as none, and is said to be.
 */
export function readDescription(
	raw: unknown,
	where = '',
	quarantined: Quarantined[] = [],
): DescriptionPart[] | undefined {
	if (raw === undefined) return undefined;
	const parsed = z.array(DescriptionPartSchema).min(1).safeParse(raw);
	if (!parsed.success) {
		quarantined.push({ where, reason: 'Expected a description' });
		return undefined;
	}
	return parsed.data;
}

/** Every named thing's field values, by its id. */
function readFieldsOf(
	doc: Y.Doc,
	quarantined: Quarantined[],
): Map<string, Record<string, FieldValue>> {
	const fields = new Map<string, Record<string, FieldValue>>();
	entitiesMap(doc).forEach((raw, id) => {
		if (!(raw instanceof Y.Map)) return;
		const values = readFieldValues(
			raw.get(ENTITY_KEYS.fields),
			`entities/${id}/fields`,
			quarantined,
		);
		if (values) fields.set(id, values);
	});
	return fields;
}

/** The polities' flags, by their ids: one gone wrong is quarantined by itself, and reads as none. */
function readFlags(doc: Y.Doc, quarantined: Quarantined[]): Record<string, Flag> {
	const flags: Record<string, Flag> = {};
	entitiesMap(doc).forEach((entity, id) => {
		if (!(entity instanceof Y.Map)) return;
		const raw = entity.get(ENTITY_KEYS.flag);
		if (raw === undefined || entity.get(ENTITY_KEYS.type) !== POLITY) return;
		const flag = FlagSchema.safeParse(raw);
		if (flag.success) flags[id] = flag.data;
		else quarantined.push({ where: `entities/${id}/flag`, reason: 'Expected a flag' });
	});
	return flags;
}

/** Every named thing's description, by its id. */
function readDescriptions(doc: Y.Doc, quarantined: Quarantined[]): Map<string, DescriptionPart[]> {
	const descriptions = new Map<string, DescriptionPart[]>();
	entitiesMap(doc).forEach((raw, id) => {
		if (!(raw instanceof Y.Map)) return;
		const description = readDescription(
			raw.get(ENTITY_KEYS.description),
			`entities/${id}/description`,
			quarantined,
		);
		if (description) descriptions.set(id, description);
	});
	return descriptions;
}

function readEntities(
	doc: Y.Doc,
	quantum: number,
	kept: KeptRead,
	quarantined: Quarantined[],
): Named {
	const seeded: NamedEntity[] = [];
	const labels: Record<string, LabelOverride> = {};
	const zoneNames = new Map<string, ZoneName>();
	const polityNames = new Map<string, PolityName>();
	const pointNames = new Map<string, PointName>();
	const routeNames = new Map<string, string>();
	const pieceNames = new Map<string, PieceName>();
	entitiesMap(doc).forEach((raw, id) => {
		const where = `entities/${id}`;
		const parsed =
			raw instanceof Y.Map
				? kept.record(raw, () => EntitySchema.safeParse(raw.toJSON()))
				: EntitySchema.safeParse(raw);
		if (!parsed.success) {
			const reason = parsed.error.issues.map((issue) => issue.message).join('; ');
			quarantined.push({ where, reason });
			return;
		}
		const { locator } = parsed.data;
		const name = typeof parsed.data.name === 'string' ? parsed.data.name : parsed.data.name.base;
		const label = readLabel(parsed.data.label, where, quantum, quarantined);
		const override = overrideOf(parsed.data.type, label);
		if (override) labels[id] = override;
		const stand = label.at;
		if (parsed.data.type === ZONE) {
			if (locator.kind !== 'features') {
				quarantined.push({ where, reason: `A ${ZONE} is not found by a ${locator.kind}` });
				return;
			}
			zoneNames.set(id, { name, ...(stand ? { stand } : {}) });
			return;
		}
		if (parsed.data.type === POLITY) {
			const subtype = SubtypeSchema.safeParse(parsed.data.subtype);
			if (locator.kind !== 'territory' || !subtype.success) {
				const reason = subtype.success
					? `A ${POLITY} is not found by a ${locator.kind}`
					: `A ${POLITY} with no class`;
				quarantined.push({ where, reason });
				return;
			}
			// A color gone wrong is quarantined by itself: the polity keeps its land and its name.
			const color = ColorSchema.safeParse(parsed.data.color);
			if (!color.success) quarantined.push({ where: `${where}/color`, reason: 'Expected a color' });
			polityNames.set(id, {
				name,
				classId: subtype.data,
				color: color.success ? color.data : FALLBACK_COLOR,
				...(stand ? { stand } : {}),
			});
			return;
		}
		const kind = pointKind(parsed.data.type);
		if (kind) {
			if (locator.kind !== 'features') {
				quarantined.push({ where, reason: `A ${kind} is not found by a ${locator.kind}` });
				return;
			}
			pointNames.set(id, { name, kind });
			return;
		}
		if (parsed.data.type === ROUTE) {
			if (locator.kind !== 'features') {
				quarantined.push({ where, reason: `A ${ROUTE} is not found by a ${locator.kind}` });
				return;
			}
			routeNames.set(id, name);
			return;
		}
		if (parsed.data.type === PIECE) {
			if (locator.kind !== 'features') {
				quarantined.push({ where, reason: `A ${PIECE} is not found by a ${locator.kind}` });
				return;
			}
			// A tone gone wrong costs a piece nothing but its tone.
			const tone = PieceToneSchema.optional().safeParse(parsed.data[ENTITY_KEYS.tone]);
			if (!tone.success) quarantined.push({ where: `${where}/tone`, reason: 'Expected a tone' });
			pieceNames.set(id, { name, ...(tone.data ? { tone: tone.data } : {}) });
			return;
		}
		// A type from a newer app is kept and passed by.
		const type = SEEDED_TYPES.find((candidate) => candidate === parsed.data.type);
		if (!type) return;
		const layerId = REGION_LAYERS[type];
		const seed =
			locator.kind === 'region' && locator.layerId === layerId
				? locator.seed
				: locator.kind === 'course' && layerId === undefined
					? locator.seed
					: undefined;
		if (seed === undefined) {
			quarantined.push({ where, reason: `A ${type} is not found by a ${locator.kind}` });
			return;
		}
		try {
			seeded.push({
				id,
				type,
				name,
				...readPoint(seed, quantum),
				...readReach(locator, where, quarantined),
			});
		} catch (error) {
			quarantined.push({ where, reason: error instanceof Error ? error.message : String(error) });
		}
	});
	return { seeded, zoneNames, polityNames, pointNames, routeNames, pieceNames, labels };
}

/** How far a seed's name was set to reach over open water, if it was. */
function readReach(
	locator: object,
	where: string,
	quarantined: Quarantined[],
): { reachM?: number } {
	if (!('reachM' in locator) || locator.reachM === undefined) return {};
	const reach = ReachSchema.safeParse(locator.reachM);
	if (reach.success) return { reachM: reach.data };
	quarantined.push({ where: `${where}/locator/reachM`, reason: issuesOf(reach.error) });
	return {};
}

const HALF = 0.5;

/** The middle of everything a zone's strokes cover; the world's middle for a zone with none. */
function middleOf(ops: readonly DecodedOp[]): { x: number; y: number } {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const { shape } of ops) {
		for (const ring of shape) {
			for (let i = 0; i + 1 < ring.length; i += 2) {
				const x = ring[i] ?? 0;
				const y = ring[i + 1] ?? 0;
				minX = Math.min(minX, x);
				maxX = Math.max(maxX, x);
				minY = Math.min(minY, y);
				maxY = Math.max(maxY, y);
			}
		}
	}
	return minX <= maxX ? { x: (minX + maxX) * HALF, y: (minY + maxY) * HALF } : { x: 0, y: 0 };
}

/**
 * The zones (DATA_MODEL §4.3), each under the entity it was painted for. A zone is nothing but
 * a name and its ground: one with no readable name, a name with no zone, and a second zone for
 * a name that has one are each quarantined, never shown by halves.
 */
function readZones(
	doc: Y.Doc,
	quantum: number,
	zoneNames: ReadonlyMap<string, ZoneName>,
	quarantined: Quarantined[],
): { zones: Zone[]; entities: NamedEntity[] } {
	const zones: Zone[] = [];
	const entities: NamedEntity[] = [];
	const painted = new Set<string>();
	featuresMap(doc).forEach((raw, id) => {
		if (!(raw instanceof Y.Map))
			quarantined.push({ where: `features/${id}`, reason: 'Expected a record' });
	});
	for (const [featureId, feature] of zoneFeatures(doc)) {
		const where = `features/${featureId}`;
		const log = feature.get(FEATURE_KEYS.ops);
		const parsed = FeatureSchema.safeParse({
			kind: feature.get(FEATURE_KEYS.kind),
			class: feature.get(FEATURE_KEYS.class),
			entityId: feature.get(FEATURE_KEYS.entityId),
		});
		if (!parsed.success || !(log instanceof Y.Array)) {
			const reason = parsed.success
				? 'Expected strokes'
				: parsed.error.issues.map((issue) => issue.message).join('; ');
			quarantined.push({ where, reason });
			continue;
		}
		const { entityId } = parsed.data;
		const named = entityId === undefined ? undefined : zoneNames.get(entityId);
		if (entityId === undefined || named === undefined) {
			quarantined.push({ where, reason: `A ${ZONE} with no name` });
			continue;
		}
		if (painted.has(entityId)) {
			quarantined.push({ where, reason: `A second ${ZONE} for one name` });
			continue;
		}
		painted.add(entityId);
		const ops = readOps(log, where, ZoneValueSchema, quantum, quarantined);
		const { name, stand } = named;
		zones.push({
			id: entityId,
			classId: parsed.data.class,
			ops: ops.map(({ id, shape, value }) => ({ id, shape, adds: value !== null })),
			...(stand ? { stand } : {}),
		});
		entities.push({ id: entityId, type: ZONE, name, ...(stand ?? middleOf(ops)) });
	}
	for (const id of zoneNames.keys()) {
		if (!painted.has(id)) {
			quarantined.push({
				where: `entities/${id}`,
				reason: `The name of a ${ZONE} that is not there`,
			});
		}
	}
	return { zones, entities };
}

/** The polities (DATA_MODEL §4.4), each standing in the middle of what was painted for it. */
function readPolities(
	political: readonly AreaOp[],
	polityNames: ReadonlyMap<string, PolityName>,
): { polities: Polity[]; entities: NamedEntity[] } {
	/** The strokes painted for each polity, by its id: every stroke is looked at once, however many polities. */
	const paintedFor = new Map<string, AreaOp[]>();
	for (const op of political) {
		if (op.value === null) continue;
		const own = paintedFor.get(op.value);
		if (own) own.push(op);
		else paintedFor.set(op.value, [op]);
	}
	const polities: Polity[] = [];
	const entities: NamedEntity[] = [];
	for (const [id, { name, classId, color, stand }] of polityNames) {
		polities.push({ id, classId, color, ...(stand ? { stand } : {}) });
		entities.push({ id, type: POLITY, name, ...(stand ?? middleOf(paintedFor.get(id) ?? [])) });
	}
	const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
	return { polities: polities.sort(byId), entities };
}

/**
 * What a point feature holds on to (DATA_MODEL §4.5), if anything this app knows. An anchor
 * gone wrong is quarantined by itself: its feature stands where it was put.
 */
function readAnchor(
	raw: unknown,
	where: string,
	quarantined: Quarantined[],
): PointFeature['anchor'] {
	if (raw === undefined) return undefined;
	const parsed = AnchorSchema.safeParse(raw);
	if (!parsed.success) {
		quarantined.push({ where: `${where}/anchor`, reason: 'Expected an anchor' });
		return undefined;
	}
	return POINT_ANCHORS.find((anchor) => anchor === parsed.data.to);
}

/**
 * The settlements and sites (DATA_MODEL §4.3), each under the entity it was put on the map
 * for. One is nothing but a name and a point: one with no readable name of its kind, a name
 * with no feature, and a second feature for a name that has one are each quarantined, never
 * shown by halves.
 */
function readPoints(
	doc: Y.Doc,
	quantum: number,
	kept: KeptRead,
	pointNames: ReadonlyMap<string, PointName>,
	quarantined: Quarantined[],
): { points: PointFeature[]; entities: NamedEntity[]; namedBy: Map<string, string> } {
	const points: PointFeature[] = [];
	const entities: NamedEntity[] = [];
	const put = new Set<string>();
	/** The entity each point feature that was read is named by, by the feature's id. */
	const namedBy = new Map<string, string>();
	for (const [featureId, feature] of pointFeatures(doc)) {
		const where = `features/${featureId}`;
		const parsed = kept.record(feature, () =>
			PointFeatureSchema.safeParse({
				kind: feature.get(FEATURE_KEYS.kind),
				class: feature.get(FEATURE_KEYS.class),
				entityId: feature.get(FEATURE_KEYS.entityId),
				pos: feature.get(FEATURE_KEYS.pos),
				anchor: feature.get(FEATURE_KEYS.anchor),
			}),
		);
		if (!parsed.success) {
			const reason = parsed.error.issues.map((issue) => issue.message).join('; ');
			quarantined.push({ where, reason });
			continue;
		}
		const { entityId } = parsed.data;
		const named = pointNames.get(entityId);
		const kind = pointKind(parsed.data.kind);
		if (!named || !kind || named.kind !== kind) {
			quarantined.push({ where, reason: `A ${parsed.data.kind} with no name` });
			continue;
		}
		if (put.has(entityId)) {
			quarantined.push({ where, reason: `A second ${kind} for one name` });
			continue;
		}
		try {
			const at = readPoint(parsed.data.pos, quantum);
			const anchor = readAnchor(parsed.data.anchor, where, quarantined);
			put.add(entityId);
			namedBy.set(featureId, entityId);
			points.push({
				id: entityId,
				kind,
				classId: parsed.data.class,
				...at,
				...(anchor ? { anchor } : {}),
			});
			entities.push({ id: entityId, type: kind, name: named.name, ...at });
		} catch (error) {
			quarantined.push({ where, reason: error instanceof Error ? error.message : String(error) });
		}
	}
	for (const [id, { kind }] of pointNames) {
		if (!put.has(id)) {
			quarantined.push({
				where: `entities/${id}`,
				reason: `The name of a ${kind} that is not there`,
			});
		}
	}
	const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
	return { points: points.sort(byId), entities, namedBy };
}

/**
 * The pieces (PLAN D161), each under the entity it was put on the map for, as a settlement is: one
 * with no readable name, a name with no piece, and a second piece for a name that has one are each
 * quarantined, never shown by halves.
 */
function readPieces(
	doc: Y.Doc,
	quantum: number,
	kept: KeptRead,
	pieceNames: ReadonlyMap<string, PieceName>,
	quarantined: Quarantined[],
): { pieces: PieceRead[]; entities: NamedEntity[] } {
	const pieces: PieceRead[] = [];
	const entities: NamedEntity[] = [];
	const put = new Set<string>();
	for (const [featureId, feature] of pieceFeatures(doc)) {
		const where = `features/${featureId}`;
		const parsed = kept.record(feature, () =>
			PieceFeatureSchema.safeParse({
				kind: feature.get(FEATURE_KEYS.kind),
				class: feature.get(FEATURE_KEYS.class),
				entityId: feature.get(FEATURE_KEYS.entityId),
				pos: feature.get(FEATURE_KEYS.pos),
			}),
		);
		if (!parsed.success) {
			quarantined.push({ where, reason: issuesOf(parsed.error) });
			continue;
		}
		const { entityId: id, class: classId, pos } = parsed.data;
		const named = pieceNames.get(id);
		if (!named || put.has(id)) {
			const reason = named ? `A second ${PIECE} for one name` : `A ${PIECE} with no name`;
			quarantined.push({ where, reason });
			continue;
		}
		try {
			const at = readPoint(pos, quantum);
			put.add(id);
			pieces.push({ id, classId, ...at, ...(named.tone ? { tone: named.tone } : {}) });
			entities.push({ id, type: PIECE, name: named.name, ...at });
		} catch (error) {
			quarantined.push({ where, reason: error instanceof Error ? error.message : String(error) });
		}
	}
	for (const id of pieceNames.keys()) {
		if (put.has(id)) continue;
		quarantined.push({
			where: `entities/${id}`,
			reason: `The name of a ${PIECE} that is not there`,
		});
	}
	return { pieces: pieces.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)), entities };
}

/** A route's stroke is a line through two points at least. */
const MIN_PATH_VALUES = 4;

/**
 * The points a route's way must pass, where its bends were dragged: none where none were, and
 * none where they cannot be read, which is quarantined by itself and costs the route nothing else.
 */
function readVias(
	raw: unknown,
	where: string,
	quantum: number,
	quarantined: Quarantined[],
): Float64Array | undefined {
	if (raw === undefined) return undefined;
	const fail = () => {
		quarantined.push({ where, reason: 'Expected the points a way must pass' });
		return undefined;
	};
	if (!(raw instanceof Uint8Array)) return fail();
	try {
		const { kind, rings } = decodeRings(raw, quantum);
		const [vias] = rings;
		if (
			kind !== GeometryKind.path ||
			rings.length !== 1 ||
			!vias ||
			vias.length > MAX_ROUTE_BENDS * 2
		) {
			return fail();
		}
		return vias.length > 0 ? vias : undefined;
	} catch {
		return fail();
	}
}

/**
 * What an end of a route holds on to: a settlement or a site, by the id of the entity it is
 * named by, or another route that was read, by its own id. An anchor that cannot be read is
 * quarantined by itself; one to a feature that is gone, to the route's own, or to something a
 * newer app knows, is passed by. Either way the end lies where the stroke was drawn.
 */
function readEnd(
	raw: unknown,
	where: string,
	own: string,
	named: ReadonlyMap<string, string>,
	routes: ReadonlySet<string>,
	quarantined: Quarantined[],
): RouteEnd | undefined {
	if (raw === undefined) return undefined;
	if (!AnchorSchema.safeParse(raw).success) {
		quarantined.push({ where, reason: 'Expected an anchor' });
		return undefined;
	}
	const held = FeatureAnchorSchema.safeParse(raw);
	if (!held.success) return undefined;
	const { featureId } = held.data;
	const point = named.get(featureId);
	if (point !== undefined) return { point };
	return featureId !== own && routes.has(featureId) ? { route: featureId } : undefined;
}

/**
 * The routes (DATA_MODEL §4.3), by id: each as the stroke it was drawn with, how far from it
 * its way may run, what its ends were drawn from and to, and the entity it is named by. One
 * whose record or stroke cannot be read is quarantined. Its name is read on its own: a link
 * that cannot be read, to a name that is not there, or to one another route already has is
 * quarantined by itself, and the route reads as one with no name; a road's name that no
 * route holds is quarantined.
 */
function readRoutes(
	doc: Y.Doc,
	quantum: number,
	kept: KeptRead,
	named: ReadonlyMap<string, string>,
	routeNames: ReadonlyMap<string, string>,
	quarantined: Quarantined[],
): { routes: RouteFeature[]; entities: NamedEntity[] } {
	/** Each route whose stroke was read, with what its record says its ends hold on to. */
	const drawn: {
		route: RouteFeature;
		where: string;
		start: unknown;
		end: unknown;
		entityId: unknown;
		bends: unknown;
	}[] = [];
	for (const [featureId, feature] of routeFeatures(doc)) {
		const where = `features/${featureId}`;
		const parsed = kept.record(feature, () =>
			RouteFeatureSchema.safeParse({
				kind: feature.get(FEATURE_KEYS.kind),
				class: feature.get(FEATURE_KEYS.class),
				path: feature.get(FEATURE_KEYS.path),
				start: feature.get(FEATURE_KEYS.start),
				end: feature.get(FEATURE_KEYS.end),
			}),
		);
		if (!parsed.success) {
			const reason = parsed.error.issues.map((issue) => issue.message).join('; ');
			quarantined.push({ where, reason });
			continue;
		}
		try {
			const { kind, rings } = decodeRings(parsed.data.path.points, quantum);
			const [path] = rings;
			if (
				kind !== GeometryKind.path ||
				rings.length !== 1 ||
				!path ||
				path.length < MIN_PATH_VALUES
			) {
				quarantined.push({ where, reason: 'Expected a line through two points or more' });
				continue;
			}
			drawn.push({
				route: {
					id: featureId,
					classId: parsed.data.class,
					path,
					corridorM: parsed.data.path.corridor * quantum,
				},
				where,
				start: parsed.data.start,
				end: parsed.data.end,
				entityId: feature.get(FEATURE_KEYS.entityId),
				bends: feature.get(FEATURE_KEYS.vias),
			});
		} catch (error) {
			quarantined.push({ where, reason: error instanceof Error ? error.message : String(error) });
		}
	}
	// An end holds on to a route only where that route was read: so the ends come last.
	const read = new Set(drawn.map(({ route }) => route.id));
	const entities: NamedEntity[] = [];
	const held = new Set<string>();
	const routes = drawn.map(({ route, where, start, end, entityId, bends }) => {
		const from = readEnd(start, `${where}/start`, route.id, named, read, quarantined);
		const to = readEnd(end, `${where}/end`, route.id, named, read, quarantined);
		const nameOf = readRouteName(entityId, `${where}/entityId`, routeNames, held, quarantined);
		const vias = readVias(bends, `${where}/vias`, quantum, quarantined);
		if (nameOf) {
			held.add(nameOf.id);
			entities.push({ id: nameOf.id, type: ROUTE, name: nameOf.name, ...middleOfPath(route.path) });
		}
		return {
			...route,
			...(from === undefined ? {} : { from }),
			...(to === undefined ? {} : { to }),
			...(nameOf ? { entityId: nameOf.id } : {}),
			...(vias ? { vias } : {}),
		};
	});
	for (const id of routeNames.keys()) {
		if (!held.has(id)) {
			quarantined.push({
				where: `entities/${id}`,
				reason: `The name of a ${ROUTE} that is not there`,
			});
		}
	}
	return { routes, entities };
}

/**
 * The name a route's record links it to, if the link can be read, names a road that is there
 * and no route read before it has that name already; else nothing, the link quarantined.
 */
function readRouteName(
	raw: unknown,
	where: string,
	routeNames: ReadonlyMap<string, string>,
	held: ReadonlySet<string>,
	quarantined: Quarantined[],
): { id: string; name: string } | undefined {
	if (raw === undefined) return undefined;
	const parsed = RouteNameSchema.safeParse(raw);
	if (!parsed.success) {
		quarantined.push({ where, reason: 'Expected the id of a name' });
		return undefined;
	}
	const name = routeNames.get(parsed.data);
	if (name === undefined) {
		quarantined.push({ where, reason: `A ${ROUTE}'s name that is not there` });
		return undefined;
	}
	if (held.has(parsed.data)) {
		quarantined.push({ where, reason: `A second ${ROUTE} for one name` });
		return undefined;
	}
	return { id: parsed.data, name };
}

/** The middle of a line's extent: where a road's name is said to hold on, until a scene says where it stands. */
function middleOfPath(path: Float64Array): { x: number; y: number } {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (let i = 0; i + 1 < path.length; i += 2) {
		minX = Math.min(minX, path[i] ?? 0);
		maxX = Math.max(maxX, path[i] ?? 0);
		minY = Math.min(minY, path[i + 1] ?? 0);
		maxY = Math.max(maxY, path[i + 1] ?? 0);
	}
	return { x: (minX + maxX) * HALF, y: (minY + maxY) * HALF };
}

/** The strokes of every paint layer, and the logs they are read from. */
function readLayers(doc: Y.Doc, quantum: number, quarantined: Quarantined[]): WorldLayers {
	const area = (role: 'relief' | 'cover'): AreaOp[] =>
		readLayer(doc, role, quantum, quarantined).map((op) => ({
			...op,
			value: classOf(op.value, role),
		}));
	return {
		surface: readLayer(doc, 'surface', quantum, quarantined).map((op) => ({
			...op,
			value: (op.value as { surface: SurfaceOp['value'] }).surface,
		})),
		relief: area('relief'),
		cover: area('cover'),
		// A stroke gives its ground to the polity whose entity it names, or to no one. One that names
		// an entity which is no polity (a polity removed since) reads as it was painted, and the
		// engine gives that ground to no one.
		political: readLayer(doc, 'political', quantum, quarantined).map((op) => ({
			...op,
			value: op.value === null ? null : String((op.value as { entityId: unknown }).entityId),
		})),
	};
}

/** Everything named, and the zones, polities, points, routes and pieces that the names are for. */
function readThings(
	doc: Y.Doc,
	quantum: number,
	kept: KeptRead,
	political: readonly AreaOp[],
	quarantined: Quarantined[],
) {
	const { seeded, zoneNames, polityNames, pointNames, routeNames, pieceNames, labels } =
		readEntities(doc, quantum, kept, quarantined);
	const { pieces, entities: standing } = readPieces(doc, quantum, kept, pieceNames, quarantined);
	const { zones, entities: zoned } = readZones(doc, quantum, zoneNames, quarantined);
	const {
		points,
		entities: put,
		namedBy,
	} = readPoints(doc, quantum, kept, pointNames, quarantined);
	const { routes, entities: roads } = readRoutes(
		doc,
		quantum,
		kept,
		namedBy,
		routeNames,
		quarantined,
	);
	const { polities, entities: held } = readPolities(political, polityNames);
	const descriptions = readDescriptions(doc, quarantined);
	const fields = readFieldsOf(doc, quarantined);
	return {
		zones,
		polities,
		flags: readFlags(doc, quarantined),
		points,
		pieces,
		routes,
		labels,
		entities: [...seeded, ...zoned, ...held, ...put, ...roads, ...standing]
			.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
			.map((entity): NamedEntity => {
				const description = descriptions.get(entity.id);
				const values = fields.get(entity.id);
				return {
					...entity,
					...(description ? { description } : {}),
					...(values ? { fields: values } : {}),
				};
			}),
	};
}

/** What was last read of each document that has been read. */
const keptReads = new WeakMap<Y.Doc, KeptRead>();

/**
 * The world a document holds. Read again after an edit, whatever the edit did not touch is given
 * as the very object it was: every list, and every record in one.
 */
export function readWorld(doc: Y.Doc): WorldRead {
	let kept = keptReads.get(doc);
	if (!kept) {
		kept = new KeptRead(doc);
		keptReads.set(doc, kept);
	}
	const reads = kept;
	const meta = readMeta(doc);
	const { quantum } = meta.surface;
	const quarantined: Quarantined[] = [];
	/** A part of the world, read from what is under these types, with what in it could not be read. */
	const part = <T>(
		name: string,
		from: readonly (Y.Map<unknown> | Y.Array<unknown>)[],
		read: (quarantined: Quarantined[]) => T,
	): T => {
		const { value, faults } = reads.part(name, from, () => {
			const faults: Quarantined[] = [];
			return { value: read(faults), faults };
		});
		quarantined.push(...faults);
		return value;
	};
	const political = layerOps(doc, 'political');
	const logs = [
		layerOps(doc, 'surface'),
		layerOps(doc, 'relief'),
		layerOps(doc, 'cover'),
		political,
	];
	const layers = part('layers', logs, (faults) => readLayers(doc, quantum, faults));
	const things = part('things', [entitiesMap(doc), featuresMap(doc), political], (faults) =>
		readThings(doc, quantum, reads, layers.political, faults),
	);
	return {
		layers,
		...things,
		pieceLook: isPieceLook(meta.pieceLook) ? meta.pieceLook : DEFAULT_PIECE_LOOK,
		customFields: part('fields', [fieldDefsMap(doc)], (faults) => readCustomFields(doc, faults)),
		style: meta.defaultStyle,
		typeface: isTypeface(meta.typeface) ? meta.typeface : DEFAULT_TYPEFACE,
		sheet: part('sheet', [metaMap(doc)], () => readSheet(meta.sheet)),
		description: part('description', [metaMap(doc)], (faults) =>
			readDescription(meta.description, 'meta/description', faults),
		),
		settings: part('settings', [settingsMap(doc)], (faults) => readSettings(doc, faults)),
		peaks: part('peaks', [patchesMap(doc)], (faults) => readPeakPatches(doc, faults)),
		quarantined,
	};
}
