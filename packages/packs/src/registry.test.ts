import { describe, expect, it } from 'vitest';
import { fantasyPack } from './content/fantasy';
import { DEFAULT_STYLE, resolveContentPack, resolveStyle, STYLE_PACKS } from './registry';
import { atlasStyle } from './styles/atlas';
import { canvasStyle } from './styles/canvas';
import { inkStyle } from './styles/ink';
import { parchmentStyle } from './styles/parchment';

describe('pack registry', () => {
	it('resolves known references', () => {
		expect(resolveContentPack(['builtin:fantasy'])).toBe(fantasyPack);
		expect(resolveStyle('builtin:ink')).toBe(inkStyle);
		expect(resolveStyle('builtin:atlas')).toBe(atlasStyle);
		expect(resolveStyle('builtin:parchment')).toBe(parchmentStyle);
		expect(resolveStyle('builtin:canvas')).toBe(canvasStyle);
	});

	it('draws a world in Atlas unless it asks for another of the styles offered, Atlas first', () => {
		expect(DEFAULT_STYLE).toBe(atlasStyle);
		expect(STYLE_PACKS).toEqual([atlasStyle, inkStyle, parchmentStyle, canvasStyle]);
	});

	it('falls back to the defaults for unknown references', () => {
		expect(resolveContentPack(['pack:from-the-future'])).toBe(fantasyPack);
		expect(resolveStyle('style:missing')).toBe(DEFAULT_STYLE);
	});
});
