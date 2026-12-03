// A world the room opens at an older schema is kept as a version before it is migrated (DATA_MODEL
// §8): a migration is the one thing that rewrites a world as it opens.
import { SCHEMA_VERSION, schemaVersionOf } from '@map/doc';
import * as Y from 'yjs';

/** A world's state and schema as they stand, where a migration is about to change them. */
export function stateBeforeMigrating(
	doc: Y.Doc,
): { state: Uint8Array; schema: number } | undefined {
	const schema = schemaVersionOf(doc);
	if (schema === undefined || schema >= SCHEMA_VERSION) return undefined;
	return { state: Y.encodeStateAsUpdate(doc), schema };
}
