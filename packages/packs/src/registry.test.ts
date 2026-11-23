import { describe, expect, it } from 'vitest';
import { fantasyPack } from './content/fantasy';
import { resolveContentPack, resolveStyle } from './registry';
import { inkStyle } from './styles/ink';

describe('pack registry', () => {
	it('resolves known references', () => {
		expect(resolveContentPack(['builtin:fantasy'])).toBe(fantasyPack);
		expect(resolveStyle('builtin:ink')).toBe(inkStyle);
	});

	it('falls back to the defaults for unknown references', () => {
		expect(resolveContentPack(['pack:from-the-future'])).toBe(fantasyPack);
		expect(resolveStyle('style:missing')).toBe(inkStyle);
	});

	it('styles every class its content pack offers', () => {
		for (const cls of fantasyPack.cover) expect(inkStyle.cover[cls.id]).toBeDefined();
	});
});
