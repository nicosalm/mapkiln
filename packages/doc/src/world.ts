import * as Y from 'yjs';
import { PaintRoleSchema, SCHEMA_VERSION, type WorldMeta, WorldMetaSchema } from './schema';

/** Every world has exactly one surface (land/water) paint layer, with this fixed id. */
export const SURFACE_LAYER_ID = 'pl_surface';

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

export type WorldInit = Omit<WorldMeta, 'schemaVersion'>;

/** Creates a new world document. Call only once per world, by the client that creates it. */
export function createWorldDoc(init: WorldInit): Y.Doc {
	const doc = new Y.Doc();
	doc.transact(() => {
		const meta = doc.getMap(ROOT.meta);
		for (const [key, value] of Object.entries({ ...init, schemaVersion: SCHEMA_VERSION })) {
			meta.set(key, value);
		}
		const surface = new Y.Map<unknown>();
		surface.set(LAYER_KEYS.role, PaintRoleSchema.enum.surface);
		surface.set(LAYER_KEYS.name, 'Land & water');
		surface.set(LAYER_KEYS.clipTo, 'none');
		surface.set(LAYER_KEYS.ops, new Y.Array());
		doc.getMap(ROOT.paint).set(SURFACE_LAYER_ID, surface);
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

/** The op log of the surface layer. */
export function surfaceOps(doc: Y.Doc): Y.Array<unknown> {
	const layer = doc.getMap(ROOT.paint).get(SURFACE_LAYER_ID);
	const ops = layer instanceof Y.Map ? layer.get(LAYER_KEYS.ops) : undefined;
	if (!(ops instanceof Y.Array)) throw new MissingLayerError('World has no surface layer');
	return ops;
}
