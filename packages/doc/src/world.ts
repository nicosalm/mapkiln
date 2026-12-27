import {
	type NamedType,
	PIECE,
	POINT_KINDS,
	type PointKind,
	SHEET_PARTS,
	type SheetPart,
} from '@map/engine';
import * as Y from 'yjs';
import { type PaintLayerRole, SCHEMA_VERSION, type WorldMeta, WorldMetaSchema } from './schema';

/** Every world has exactly one paint layer per role below, with these fixed ids. */
export const LAYER_IDS: Record<PaintLayerRole, string> = {
	surface: 'pl_surface',
	relief: 'pl_relief',
	cover: 'pl_cover',
	political: 'pl_political',
};

/** The paint layer whose regions a type of named thing is, for the types that are regions. */
export const REGION_LAYERS: Partial<Record<NamedType, string>> = {
	landmass: LAYER_IDS.surface,
	'water-body': LAYER_IDS.surface,
	relief: LAYER_IDS.relief,
	'cover-area': LAYER_IDS.cover,
};

export const ROOT = {
	meta: 'meta',
	settings: 'settings',
	paint: 'paint',
	features: 'features',
	entities: 'entities',
	elevation: 'elevation',
	patches: 'patches',
	views: 'views',
	eras: 'eras',
	fieldDefs: 'fieldDefs',
} as const;

/** The roots the commands write to: what an undo tracks, and what restoring a version brings back. */
export const EDITED_ROOTS = [
	ROOT.paint,
	ROOT.features,
	ROOT.entities,
	ROOT.patches,
	ROOT.settings,
	ROOT.fieldDefs,
	ROOT.meta,
] as const;

/** The fields of a paint layer's record. */
export const LAYER_KEYS = { role: 'role', name: 'name', clipTo: 'clipTo', ops: 'ops' } as const;

/** Where a named thing's record keeps its description, and the world's own metadata the world's. */
const DESCRIPTION_KEY = 'description';

/** The fields of an entity's record: each a key of its own, so edits to different ones merge. */
export const ENTITY_KEYS = {
	type: 'type',
	name: 'name',
	locator: 'locator',
	label: 'label',
	subtype: 'subtype',
	color: 'color',
	/** What a piece is made in while it belongs to no polity. */
	tone: 'tone',
	/** A polity's flag, written whole: its parts are chosen together. */
	flag: 'flag',
	description: DESCRIPTION_KEY,
	/** What its Details says beside its description: a record of a value for each field (PLAN D139). */
	fields: 'fields',
} as const;

/** The fields of an entity's label settings (DATA_MODEL §4.7): a record of its own in the entity's. */
export const LABEL_KEYS = {
	placement: 'placement',
	hidden: 'hidden',
	sizeScale: 'sizeScale',
} as const;

/**
 * The fields of a feature's record, likewise; `ops` is the op log of a feature that is
 * painted, `pos` and `anchor` where a feature put at a point was put and what it holds on to,
 * `path` the stroke a line was drawn with, `start` and `end` what its ends hold on to, and
 * `vias` the points its way must pass, where its bends were dragged.
 */
export const FEATURE_KEYS = {
	kind: 'kind',
	class: 'class',
	entityId: 'entityId',
	ops: 'ops',
	pos: 'pos',
	anchor: 'anchor',
	path: 'path',
	start: 'start',
	end: 'end',
	vias: 'vias',
} as const;

/**
 * The fields of an anchor (DATA_MODEL §4.5) this app writes: what kind of thing is held on to,
 * and for one that holds on to a feature, which.
 */
export const ANCHOR_KEYS = { to: 'to', featureId: 'featureId' } as const;

/** What an anchor to another feature says it holds on to. */
export const FEATURE_ANCHOR = 'feature';

/** The kind of feature a route is (DATA_MODEL §4.3). */
export const ROUTE = 'route';

/** The kind of feature a zone is (DATA_MODEL §4.3), and the type of the entity that names one. */
export const ZONE = 'zone';

/** The type of the entity a territory is painted for (DATA_MODEL §4.4). */
export const POLITY = 'polity';

/** The keys of the metadata map that code writes by name. */
export const META_KEYS = {
	schemaVersion: 'schemaVersion',
	engineVersion: 'engineVersion',
	defaultStyle: 'defaultStyle',
	typeface: 'typeface',
	pieceLook: 'pieceLook',
	sheet: 'sheet',
	surface: 'surface',
	units: 'units',
	weather: 'weather',
	subtitle: 'subtitle',
	description: DESCRIPTION_KEY,
} as const satisfies Partial<Record<keyof WorldMeta, string>>;

const LAYER_DEFAULTS: Record<PaintLayerRole, { name: string; clipTo: 'none' | 'land' }> = {
	surface: { name: 'Land & water', clipTo: 'none' },
	relief: { name: 'Relief', clipTo: 'land' },
	cover: { name: 'Vegetation', clipTo: 'land' },
	political: { name: 'Realms', clipTo: 'land' },
};

export type WorldInit = Omit<WorldMeta, 'schemaVersion'>;

/** Adds a role's layer. Run inside a transaction, on a document that lacks it. */
function addLayer(doc: Y.Doc, role: PaintLayerRole): void {
	const layer = new Y.Map<unknown>();
	layer.set(LAYER_KEYS.role, role);
	layer.set(LAYER_KEYS.name, LAYER_DEFAULTS[role].name);
	layer.set(LAYER_KEYS.clipTo, LAYER_DEFAULTS[role].clipTo);
	layer.set(LAYER_KEYS.ops, new Y.Array());
	doc.getMap(ROOT.paint).set(LAYER_IDS[role], layer);
}

/**
 * Adds layers to a world that lacks them, the same way on every client. Two clients that
 * upgrade one world at the same moment would otherwise each create their own layer, and only
 * one would survive the merge, with everything painted on the other lost. Here the layers
 * are made in a scratch document under a fixed client id and applied as an update, which is
 * the same update whoever makes it, so applying it twice changes nothing.
 *
 * `clientId` must be used for these roles only, ever: it names this one update.
 */
export function addLayersForAll(
	doc: Y.Doc,
	roles: readonly PaintLayerRole[],
	clientId: number,
	origin: object,
): void {
	const scratch = new Y.Doc();
	scratch.clientID = clientId;
	scratch.transact(() => {
		for (const role of roles) addLayer(scratch, role);
	});
	Y.applyUpdate(doc, Y.encodeStateAsUpdate(scratch), origin);
	scratch.destroy();
}

/** The schema a document is at, or undefined for one that has nothing in it yet. */
export function schemaVersionOf(doc: Y.Doc): number | undefined {
	const version = Number(metaMap(doc).get(META_KEYS.schemaVersion));
	return Number.isFinite(version) ? version : undefined;
}

/** Creates a new world document. Call only once per world, by the client that creates it. */
export function createWorldDoc(init: WorldInit): Y.Doc {
	const doc = new Y.Doc();
	doc.transact(() => {
		const meta = doc.getMap(ROOT.meta);
		for (const [key, value] of Object.entries({ ...init, schemaVersion: SCHEMA_VERSION })) {
			meta.set(key, value);
		}
		for (const role of Object.keys(LAYER_IDS) as PaintLayerRole[]) addLayer(doc, role);
	});
	return doc;
}

export function metaMap(doc: Y.Doc): Y.Map<unknown> {
	return doc.getMap(ROOT.meta);
}

/**
 * The world's own settings: setting id to value. A root map, which every client has from the
 * start, so nothing has to create it.
 */
export function settingsMap(doc: Y.Doc): Y.Map<unknown> {
	return doc.getMap(ROOT.settings);
}

/**
 * Small tweaks to what the engine makes (DATA_MODEL §4.6), one record to each part of each:
 * keyed by what the part changes, so parts set at once by two people both stand. A root map,
 * which every client has from the start.
 */
export function patchesMap(doc: Y.Doc): Y.Map<unknown> {
	return doc.getMap(ROOT.patches);
}

/** What a patch of a peak targets: the peak, by the id of the scatter point it stands at. */
export const PEAK_TARGET = 'peak/';

/** The parts of a peak's patch, each a record of its own. */
export const PEAK_PARTS = {
	removed: 'remove',
	offset: 'offset',
	scale: 'scale',
	shape: 'shape',
} as const;
export type PeakPart = (typeof PEAK_PARTS)[keyof typeof PEAK_PARTS];

/** The key a part of a peak's patch is kept under. */
export function peakPatchKey(peakId: string, part: PeakPart): string {
	return `${PEAK_TARGET}${peakId}/${part}`;
}

/** The fields a world defines for itself, by id (PLAN D139), beside those its packs offer. */
export function fieldDefsMap(doc: Y.Doc): Y.Map<unknown> {
	return doc.getMap(ROOT.fieldDefs);
}

/** Named things by id. A root map, which every client has from the start. */
export function entitiesMap(doc: Y.Doc): Y.Map<unknown> {
	return doc.getMap(ROOT.entities);
}

/** The name an entity bears, or nothing where there is no such entity. */
export function entityName(doc: Y.Doc, id: unknown): string | undefined {
	const entity = typeof id === 'string' ? entitiesMap(doc).get(id) : undefined;
	const name = entity instanceof Y.Map ? entity.get(ENTITY_KEYS.name) : undefined;
	return typeof name === 'string' ? name : undefined;
}

/** Features by id (DATA_MODEL §4.3). A root map, which every client has from the start. */
export function featuresMap(doc: Y.Doc): Y.Map<unknown> {
	return doc.getMap(ROOT.features);
}

/** The zones among the features, by id, so every client reads and writes them in one order. */
export function zoneFeatures(doc: Y.Doc): [string, Y.Map<unknown>][] {
	const zones: [string, Y.Map<unknown>][] = [];
	featuresMap(doc).forEach((feature, id) => {
		if (feature instanceof Y.Map && feature.get(FEATURE_KEYS.kind) === ZONE) {
			zones.push([id, feature]);
		}
	});
	return zones.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** The pieces on the map (PLAN D161), by id, so every client reads and writes them in one order. */
export function pieceFeatures(doc: Y.Doc): [string, Y.Map<unknown>][] {
	const pieces: [string, Y.Map<unknown>][] = [];
	featuresMap(doc).forEach((feature, id) => {
		if (feature instanceof Y.Map && feature.get(FEATURE_KEYS.kind) === PIECE) {
			pieces.push([id, feature]);
		}
	});
	return pieces.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** The kind of point feature a record's kind names, if it names one. */
export function pointKind(kind: unknown): PointKind | undefined {
	return POINT_KINDS.find((candidate) => candidate === kind);
}

/**
 * The features put on the map at a point (DATA_MODEL §4.3), by id, so every client reads and
 * writes them in one order.
 */
export function pointFeatures(doc: Y.Doc): [string, Y.Map<unknown>][] {
	const points: [string, Y.Map<unknown>][] = [];
	featuresMap(doc).forEach((feature, id) => {
		if (feature instanceof Y.Map && pointKind(feature.get(FEATURE_KEYS.kind)) !== undefined) {
			points.push([id, feature]);
		}
	});
	return points.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** The routes drawn on the map (DATA_MODEL §4.3), by id, so every client reads them in one order. */
export function routeFeatures(doc: Y.Doc): [string, Y.Map<unknown>][] {
	const routes: [string, Y.Map<unknown>][] = [];
	featuresMap(doc).forEach((feature, id) => {
		if (feature instanceof Y.Map && feature.get(FEATURE_KEYS.kind) === ROUTE) {
			routes.push([id, feature]);
		}
	});
	return routes.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

export function readMeta(doc: Y.Doc): WorldMeta {
	return WorldMetaSchema.parse(metaMap(doc).toJSON());
}

export class MissingLayerError extends Error {}

/** The op log of a paint layer. */
export function layerOps(doc: Y.Doc, role: PaintLayerRole): Y.Array<unknown> {
	const layer = doc.getMap(ROOT.paint).get(LAYER_IDS[role]);
	const ops = layer instanceof Y.Map ? layer.get(LAYER_KEYS.ops) : undefined;
	if (!(ops instanceof Y.Array)) throw new MissingLayerError(`World has no ${role} layer`);
	return ops;
}

/**
 * What is shown on the sheet a print is laid on, as a world's metadata keeps it, in the order
 * the sheet lists its parts: a part this app does not know is passed by.
 */
export function readSheet(raw: unknown): SheetPart[] {
	const parts =
		raw !== null && typeof raw === 'object' ? (raw as { parts?: unknown }).parts : undefined;
	return Array.isArray(parts) ? SHEET_PARTS.filter((part) => parts.includes(part)) : [];
}
