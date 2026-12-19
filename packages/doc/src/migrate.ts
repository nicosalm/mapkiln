// Schema migrations (DATA_MODEL §8). Each step upgrades one version. Steps are additive
// within a schema major, so older clients keep working, and safe to run on several clients at
// once: what a step adds either is the same whoever adds it, or is told apart by its id.
import * as Y from 'yjs';
import { PaintOpSchema, SCHEMA_VERSION } from './schema';
import {
	addLayersForAll,
	ENTITY_KEYS,
	entitiesMap,
	layerOps,
	META_KEYS,
	metaMap,
	readMeta,
} from './world';

export interface Migration {
	from: number;
	run: (doc: Y.Doc) => void;
}

const MIGRATION_ORIGIN = { system: 'migration' };
/** The client id the relief and cover layers of schema 2 are created under, on every client. */
const AREA_LAYERS_CLIENT_ID = 2;
/** The client id the political layer of schema 4 is created under, on every client. */
const POLITICAL_LAYER_CLIENT_ID = 4;
/**
 * In schema 3 the fantasy pack's marsh, a ground cover, became lowland, a relief class: low
 * ground is a shape of the land, and trees may grow on it.
 */
const MARSH = { pack: 'builtin:fantasy', cover: 'marsh', relief: 'lowland' } as const;
const LOWLAND_ID_SUFFIX = ':lowland';

/** Ordered migrations, one per schema version. */
export const MIGRATIONS: readonly Migration[] = [
	{
		// v2: relief and cover paint layers (mountains, forests and the like).
		from: 1,
		run: (doc) =>
			addLayersForAll(doc, ['relief', 'cover'], AREA_LAYERS_CLIENT_ID, MIGRATION_ORIGIN),
	},
	{
		// v3: a world's own settings (a root map, nothing to create), and marsh as lowland.
		// Every marsh stroke is painted again as lowland, under an id made from its own, so a
		// second client doing the same adds nothing new. The strokes go first on the relief
		// layer: whatever relief was painted since stays on top. The marsh strokes stay where
		// they are, and are no longer drawn.
		from: 2,
		run: (doc) => {
			if (!readMeta(doc).packs.includes(MARSH.pack)) return;
			const lowland: unknown[] = [];
			layerOps(doc, 'cover').forEach((raw) => {
				const op = PaintOpSchema.safeParse(raw);
				const value = op.success ? (op.data.value as { cover?: unknown } | null) : null;
				if (!op.success || value?.cover !== MARSH.cover) return;
				lowland.push({
					...op.data,
					id: `${op.data.id}${LOWLAND_ID_SUFFIX}`,
					value: { relief: MARSH.relief },
				});
			});
			if (lowland.length > 0) layerOps(doc, 'relief').insert(0, lowland);
		},
	},
	{
		// v4: the political paint layer, where the land polities hold is painted (PLAN D74).
		from: 3,
		run: (doc) => addLayersForAll(doc, ['political'], POLITICAL_LAYER_CLIENT_ID, MIGRATION_ORIGIN),
	},
	{
		// v5: a world's surface may name its middle and keep the frame its weather is worked out
		// within (PLAN D133). Nothing to change: the step is there so a client that would place a
		// resized world's edges about the origin refuses it and asks to reload.
		from: 4,
		run: () => undefined,
	},
];

export class NewerSchemaError extends Error {}

/** Brings `doc` up to `target`. Returns the number of steps applied. */
export function migrate(
	doc: Y.Doc,
	migrations: readonly Migration[] = MIGRATIONS,
	target: number = SCHEMA_VERSION,
): number {
	const current = Number(metaMap(doc).get(META_KEYS.schemaVersion));
	if (current > target) {
		throw new NewerSchemaError(
			`World uses schema ${current}; this app understands up to ${target}. Reload to update.`,
		);
	}
	let version = current;
	let applied = 0;
	doc.transact(() => {
		while (version < target) {
			const step = migrations.find((migration) => migration.from === version);
			if (!step) throw new Error(`No migration from schema ${version}`);
			step.run(doc);
			version += 1;
			applied += 1;
		}
		if (applied > 0) metaMap(doc).set(META_KEYS.schemaVersion, version);
	}, MIGRATION_ORIGIN);
	return applied;
}

const CLAIM_ORIGIN = { system: 'claim' };

/**
 * Gives every entity its label record, for worlds named before commands made one with every
 * entity (2026-11-28). Without it, two people setting a name's first label part at once would
 * each make a record and one would be lost. Run on a world before it is first shared, as it is
 * claimed into the cloud; it is not an edit anyone can undo. Returns how many were made.
 */
export function ensureLabelRecords(doc: Y.Doc): number {
	let made = 0;
	doc.transact(() => {
		entitiesMap(doc).forEach((entity) => {
			if (entity instanceof Y.Map && !(entity.get(ENTITY_KEYS.label) instanceof Y.Map)) {
				entity.set(ENTITY_KEYS.label, new Y.Map<unknown>());
				made += 1;
			}
		});
	}, CLAIM_ORIGIN);
	return made;
}
