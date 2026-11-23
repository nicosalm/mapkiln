// Schema migrations (DATA_MODEL §8). Each step upgrades one version inside a single
// transaction. Steps are additive within a schema major, so older clients keep working.
import type * as Y from 'yjs';
import { SCHEMA_VERSION } from './schema';
import { ensureLayer, metaMap } from './world';

export interface Migration {
	from: number;
	run: (doc: Y.Doc) => void;
}

/** Ordered migrations, one per schema version. */
export const MIGRATIONS: readonly Migration[] = [
	{
		// v2: relief and cover paint layers (mountains, forests and the like).
		from: 1,
		run: (doc) => {
			ensureLayer(doc, 'relief');
			ensureLayer(doc, 'cover');
		},
	},
];

export class NewerSchemaError extends Error {}

const MIGRATION_ORIGIN = { system: 'migration' };
const SCHEMA_KEY = 'schemaVersion';

/** Brings `doc` up to `target`. Returns the number of steps applied. */
export function migrate(
	doc: Y.Doc,
	migrations: readonly Migration[] = MIGRATIONS,
	target: number = SCHEMA_VERSION,
): number {
	const current = Number(metaMap(doc).get(SCHEMA_KEY));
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
		if (applied > 0) metaMap(doc).set(SCHEMA_KEY, version);
	}, MIGRATION_ORIGIN);
	return applied;
}
