import type { NamedType } from '@map/engine';
import * as Y from 'yjs';
import { type PaintLayerRole, SCHEMA_VERSION, type WorldMeta, WorldMetaSchema } from './schema';

/** Every world has exactly one paint layer per role below, with these fixed ids. */
export const LAYER_IDS: Record<PaintLayerRole, string> = {
	surface: 'pl_surface',
	relief: 'pl_relief',
	cover: 'pl_cover',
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

const LAYER_KEYS = { role: 'role', name: 'name', clipTo: 'clipTo', ops: 'ops' } as const;

/** The fields of an entity's record: each a key of its own, so edits to different ones merge. */
export const ENTITY_KEYS = { type: 'type', name: 'name', locator: 'locator' } as const;

/** The keys of the metadata map that code writes by name. */
export const META_KEYS = {
	schemaVersion: 'schemaVersion',
	defaultStyle: 'defaultStyle',
} as const satisfies Partial<Record<keyof WorldMeta, string>>;

const LAYER_DEFAULTS: Record<PaintLayerRole, { name: string; clipTo: 'none' | 'land' }> = {
	surface: { name: 'Land & water', clipTo: 'none' },
	relief: { name: 'Relief', clipTo: 'land' },
	cover: { name: 'Vegetation', clipTo: 'land' },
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

/** Named things by id. A root map, which every client has from the start. */
export function entitiesMap(doc: Y.Doc): Y.Map<unknown> {
	return doc.getMap(ROOT.entities);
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
