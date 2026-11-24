import { describe, expect, it } from 'vitest';
import { fantasyPack } from './content/fantasy';
import { COLOR_STYLE, DEFAULT_STYLE, resolveContentPack, resolveStyle } from './registry';
import { atlasStyle } from './styles/atlas';
import { inkStyle } from './styles/ink';

describe('pack registry', () => {
	it('resolves known references', () => {
		expect(resolveContentPack(['builtin:fantasy'])).toBe(fantasyPack);
		expect(resolveStyle('builtin:ink')).toBe(inkStyle);
		expect(resolveStyle('builtin:atlas')).toBe(atlasStyle);
	});

	it('draws a world without color unless it asks for it', () => {
		expect(DEFAULT_STYLE).toBe(inkStyle);
		expect(COLOR_STYLE).toBe(atlasStyle);
	});

	it('falls back to the defaults for unknown references', () => {
		expect(resolveContentPack(['pack:from-the-future'])).toBe(fantasyPack);
		expect(resolveStyle('style:missing')).toBe(inkStyle);
	});
});
