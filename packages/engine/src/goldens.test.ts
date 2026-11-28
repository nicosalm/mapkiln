// After an intentional change, review the visual result, then run with UPDATE_GOLDENS=1.
import { readFileSync, writeFileSync } from 'node:fs';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import { FOLD_SNAPSHOT_VERSION } from './fold-snapshot';
import { archipelagoFoldGolden, archipelagoGolden } from './goldens';

const GOLDEN_PATH = new URL('../goldens/archipelago.json', import.meta.url);
const FOLD_GOLDEN_PATH = new URL('../goldens/archipelago-fold.json', import.meta.url);

describe('scene goldens', () => {
	it('archipelago matches its golden', async () => {
		const actual = archipelagoGolden(await testFaces());
		if (process.env.UPDATE_GOLDENS)
			writeFileSync(GOLDEN_PATH, `${JSON.stringify(actual, null, '\t')}\n`);
		expect(actual).toEqual(JSON.parse(readFileSync(GOLDEN_PATH, 'utf8')));
	});

	it('archipelago folds exactly as stored snapshots expect', () => {
		const actual = { version: FOLD_SNAPSHOT_VERSION, fingerprint: archipelagoFoldGolden() };
		if (process.env.UPDATE_GOLDENS)
			writeFileSync(FOLD_GOLDEN_PATH, `${JSON.stringify(actual, null, '\t')}\n`);
		const golden = JSON.parse(readFileSync(FOLD_GOLDEN_PATH, 'utf8'));
		expect(
			actual.fingerprint === golden.fingerprint || actual.version > golden.version,
			'Fold output changed: bump FOLD_SNAPSHOT_VERSION so old snapshots are ignored, then update goldens',
		).toBe(true);
		expect(actual).toEqual(golden);
	});
});
