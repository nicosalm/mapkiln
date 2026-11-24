import { createWorldDoc, readMeta } from '@map/doc';
import { describe, expect, it } from 'vitest';
import { NEW_WORLD_INIT, newWorldInit } from './worlds';

describe('newWorldInit', () => {
	it('gives each new world a seed of its own and the same settings otherwise', () => {
		const first = newWorldInit();
		const second = newWorldInit();
		expect(first.seed).not.toBe(second.seed);
		expect({ ...first, seed: NEW_WORLD_INIT.seed }).toEqual(NEW_WORLD_INIT);
	});

	it('makes a seed the document accepts', () => {
		const init = newWorldInit();
		expect(readMeta(createWorldDoc(init)).seed).toBe(init.seed);
	});
});
