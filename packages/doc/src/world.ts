import * as Y from 'yjs';
import { type PaintLayerRole, SCHEMA_VERSION, type WorldMeta, WorldMetaSchema } from './schema';

/** Every world has exactly one paint layer per role below, with these fixed ids. */
export const LAYER_IDS: Record<PaintLayerRole, string> = {
	surface: 'pl_surface',
	relief: 'pl_relief',
	cover: 'pl_cover',
};

export const ROOT = {
	meta: 'meta',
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

const LAYER_DEFAULTS: Record<PaintLayerRole, { name: string; clipTo: 'none' | 'land' }> = {
	surface: { name: 'Land & water', clipTo: 'none' },
	relief: { name: 'Relief', clipTo: 'land' },
	cover: { name: 'Vegetation', clipTo: 'land' },
};

export type WorldInit = Omit<WorldMeta, 'schemaVersion'>;

/** Adds a role's layer if the world lacks it. Run inside a transaction. */
export function ensureLayer(doc: Y.Doc, role: PaintLayerRole): void {
	const paint = doc.getMap(ROOT.paint);
	if (paint.has(LAYER_IDS[role])) return;
	const layer = new Y.Map<unknown>();
	layer.set(LAYER_KEYS.role, role);
	layer.set(LAYER_KEYS.name, LAYER_DEFAULTS[role].name);
	layer.set(LAYER_KEYS.clipTo, LAYER_DEFAULTS[role].clipTo);
	layer.set(LAYER_KEYS.ops, new Y.Array());
	paint.set(LAYER_IDS[role], layer);
}

/** Creates a new world document. Call only once per world, by the client that creates it. */
export function createWorldDoc(init: WorldInit): Y.Doc {
	const doc = new Y.Doc();
	doc.transact(() => {
		const meta = doc.getMap(ROOT.meta);
		for (const [key, value] of Object.entries({ ...init, schemaVersion: SCHEMA_VERSION })) {
			meta.set(key, value);
		}
		for (const role of Object.keys(LAYER_IDS) as PaintLayerRole[]) ensureLayer(doc, role);
	});
	return doc;
}

export function metaMap(doc: Y.Doc): Y.Map<unknown> {
	return doc.getMap(ROOT.meta);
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
