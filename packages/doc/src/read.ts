// Tolerant reads: each record is validated on its own. A bad record (from a buggy or
// malicious client) is quarantined and reported, never allowed to break the editor.
import {
	type AreaOp,
	type NamedType,
	type Polity,
	SEEDED_TYPES,
	type SurfaceOp,
	type WorldLayers,
	type Zone,
} from '@map/engine';
import type { Ring } from '@map/scene';
import * as Y from 'yjs';
import type { z } from 'zod';
import { decodeRings, GeometryKind } from './geometry';
import {
	ColorSchema,
	EntitySchema,
	FeatureSchema,
	LabelSchema,
	type PaintLayerRole,
	PaintOpSchema,
	PaintValueSchemas,
	SettingIdSchema,
	SettingValueSchema,
	SubtypeSchema,
	ZoneValueSchema,
} from './schema';
import {
	entitiesMap,
	FEATURE_KEYS,
	featuresMap,
	layerOps,
	POLITY,
	REGION_LAYERS,
	readMeta,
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
	 * which stands in until a scene says where its name stands.
	 */
	x: number;
	y: number;
}

export interface WorldRead {
	layers: WorldLayers;
	/** The zones painted over the map, by the id of their record, each under its entity's id. */
	zones: Zone[];
	/** The polities there are, by id: what the political layer's strokes are painted for. */
	polities: Polity[];
	/** Everything named, by id, so every client lists them alike. */
	entities: NamedEntity[];
	/** The style the world asks to be drawn in: a reference, which may name one this app lacks. */
	style: string;
	/** What the world has tuned for itself: setting id to value. */
	settings: Record<string, number>;
	quarantined: Quarantined[];
}

interface DecodedOp {
	id: string;
	value: unknown;
	shape: Ring[];
	corridorM: number;
	roughness: number;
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
		const where = `${at}/ops/${index}`;
		const parsed = PaintOpSchema.safeParse(raw);
		const value = parsed.success ? values.safeParse(parsed.data.value) : undefined;
		if (!parsed.success || !value?.success) {
			const issues = parsed.success ? (value?.error?.issues ?? []) : parsed.error.issues;
			quarantined.push({ where, reason: issues.map((issue) => issue.message).join('; ') });
			return;
		}
		// A stroke is its id: clients that add the same one at once (a migration) add it once.
		if (seen.has(parsed.data.id)) return;
		seen.add(parsed.data.id);
		try {
			const { rings } = decodeRings(parsed.data.geom, quantum);
			ops.push({
				id: parsed.data.id,
				value: value.data,
				shape: rings,
				corridorM: parsed.data.corridor * quantum,
				roughness: parsed.data.roughness,
			});
		} catch (error) {
			quarantined.push({ where, reason: error instanceof Error ? error.message : String(error) });
		}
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

/**
 * Where a name was put by hand (DATA_MODEL §4.7), if it was. A label gone wrong is
 * quarantined by itself: its name stands as one left to itself does.
 */
function readStand(
	label: unknown,
	where: string,
	quantum: number,
	quarantined: Quarantined[],
): { x: number; y: number } | undefined {
	if (label === undefined) return undefined;
	const parsed = LabelSchema.safeParse(label);
	try {
		if (!parsed.success)
			throw new Error(parsed.error.issues.map(({ message }) => message).join('; '));
		const { placement } = parsed.data;
		return placement === undefined || placement === 'auto'
			? undefined
			: readPoint(placement.manual.pos, quantum);
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		quarantined.push({ where: `${where}/label`, reason });
		return undefined;
	}
}

function readEntities(doc: Y.Doc, quantum: number, quarantined: Quarantined[]): Named {
	const seeded: NamedEntity[] = [];
	const zoneNames = new Map<string, ZoneName>();
	const polityNames = new Map<string, PolityName>();
	entitiesMap(doc).forEach((raw, id) => {
		const where = `entities/${id}`;
		const parsed = EntitySchema.safeParse(raw instanceof Y.Map ? raw.toJSON() : raw);
		if (!parsed.success) {
			const reason = parsed.error.issues.map((issue) => issue.message).join('; ');
			quarantined.push({ where, reason });
			return;
		}
		const { locator } = parsed.data;
		const name = typeof parsed.data.name === 'string' ? parsed.data.name : parsed.data.name.base;
		if (parsed.data.type === ZONE) {
			if (locator.kind !== 'features') {
				quarantined.push({ where, reason: `A ${ZONE} is not found by a ${locator.kind}` });
				return;
			}
			const stand = readStand(parsed.data.label, where, quantum, quarantined);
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
			const stand = readStand(parsed.data.label, where, quantum, quarantined);
			polityNames.set(id, {
				name,
				classId: subtype.data,
				color: color.success ? color.data : FALLBACK_COLOR,
				...(stand ? { stand } : {}),
			});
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
			seeded.push({ id, type, name, ...readPoint(seed, quantum) });
		} catch (error) {
			quarantined.push({ where, reason: error instanceof Error ? error.message : String(error) });
		}
	});
	return { seeded, zoneNames, polityNames };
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

/**
 * The polities (DATA_MODEL §4.4) and the strokes of the political layer. A stroke gives its
 * ground to the polity whose entity it names, or to no one; one that names an entity which
 * is no polity (a polity removed since) reads as it was painted, and the engine gives that
 * ground to no one.
 */
function readPolitical(
	doc: Y.Doc,
	quantum: number,
	polityNames: ReadonlyMap<string, PolityName>,
	quarantined: Quarantined[],
): { political: AreaOp[]; polities: Polity[]; entities: NamedEntity[] } {
	const political: AreaOp[] = readLayer(doc, 'political', quantum, quarantined).map((op) => ({
		...op,
		value: op.value === null ? null : String((op.value as { entityId: unknown }).entityId),
	}));
	const polities: Polity[] = [];
	const entities: NamedEntity[] = [];
	for (const [id, { name, classId, color, stand }] of polityNames) {
		polities.push({ id, classId, color, ...(stand ? { stand } : {}) });
		const own = political.filter(({ value }) => value === id);
		entities.push({ id, type: POLITY, name, ...(stand ?? middleOf(own)) });
	}
	const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
	return { political, polities: polities.sort(byId), entities };
}

export function readWorld(doc: Y.Doc): WorldRead {
	const meta = readMeta(doc);
	const { quantum } = meta.surface;
	const quarantined: Quarantined[] = [];
	const surface: SurfaceOp[] = readLayer(doc, 'surface', quantum, quarantined).map((op) => ({
		...op,
		value: (op.value as { surface: SurfaceOp['value'] }).surface,
	}));
	const area = (role: 'relief' | 'cover'): AreaOp[] =>
		readLayer(doc, role, quantum, quarantined).map((op) => ({
			...op,
			value: classOf(op.value, role),
		}));
	const { seeded, zoneNames, polityNames } = readEntities(doc, quantum, quarantined);
	const { zones, entities: zoned } = readZones(doc, quantum, zoneNames, quarantined);
	const {
		political,
		polities,
		entities: held,
	} = readPolitical(doc, quantum, polityNames, quarantined);
	const layers = { surface, relief: area('relief'), cover: area('cover'), political };
	return {
		layers,
		zones,
		polities,
		entities: [...seeded, ...zoned, ...held].sort((a, b) =>
			a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
		),
		style: meta.defaultStyle,
		settings: readSettings(doc, quarantined),
		quarantined,
	};
}
