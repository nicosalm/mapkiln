import { createWorldDoc, SCHEMA_VERSION } from '@map/doc';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { stateBeforeMigrating } from '../src/migration';

const INIT = {
	engineVersion: 1,
	seed: 7,
	surface: { kind: 'flat' as const, width: 800_000, height: 400_000, quantum: 10 },
	surfaceDefault: 'water' as const,
	units: 'km' as const,
	packs: ['builtin:fantasy'],
	defaultStyle: 'builtin:ink',
};

describe('stateBeforeMigrating', () => {
	it('gives the state of a world at an older schema, as it stands', () => {
		const doc = createWorldDoc(INIT);
		doc.getMap('meta').set('schemaVersion', SCHEMA_VERSION - 1);
		const before = stateBeforeMigrating(doc);
		expect(before?.schema).toBe(SCHEMA_VERSION - 1);
		const copy = new Y.Doc();
		Y.applyUpdate(copy, before?.state ?? new Uint8Array());
		expect(copy.getMap('meta').get('schemaVersion')).toBe(SCHEMA_VERSION - 1);
	});

	it('gives nothing for a world at this schema, or one with nothing in it yet', () => {
		expect(stateBeforeMigrating(createWorldDoc(INIT))).toBeUndefined();
		expect(stateBeforeMigrating(new Y.Doc())).toBeUndefined();
	});
});
