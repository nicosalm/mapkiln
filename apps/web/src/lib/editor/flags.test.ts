import { FLAG_SYMBOL_GROUPS, STYLE_PACKS } from '@map/packs';
import { flagSymbolArt } from '@map/packs/flag-symbols';
import { FLAG_LAYOUT_GROUPS, flagLayout, flagPixels } from '@map/scene';
import { describe, expect, it } from 'vitest';
import { contrast, rgbOf } from '../theme/contrast';
import {
	flagColorHex,
	flagColorName,
	flagColors,
	flagDrawing,
	layoutGroupOf,
	randomLook,
	symbolColorFor,
	symbolGroupOf,
} from './flags';

const SCHEMES = ['light', 'dark'] as const;
const [atlas] = STYLE_PACKS;
if (!atlas) throw new Error('No style');
/** Numbers from 0 to 1 that come out the same each run. */
function numbers(seed: number): () => number {
	let state = seed;
	return () => {
		state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
		return state / 2 ** 32;
	};
}
const TRIES = 2_000;
const looks = Array.from({ length: TRIES }, (_, seed) => randomLook(atlas, numbers(seed * 7_919)));
const SYMBOLS = FLAG_SYMBOL_GROUPS.flatMap(({ symbols }) => symbols);

describe('the symbols a flag may bear', () => {
	it.each(SYMBOLS)(
		'$label is drawn in both sizes, within its box and with no row cut short',
		({ id }) => {
			const art = flagSymbolArt(id);
			for (const [rows, width, height] of [
				[art?.large, 52, 48],
				[art?.small, 27, 25],
			] as const) {
				expect(rows?.length).toBeGreaterThan(8);
				expect(rows?.length).toBeLessThanOrEqual(height);
				const widths = new Set(rows?.map((row) => row.length));
				expect(widths.size).toBe(1);
				expect(Math.max(...widths)).toBeLessThanOrEqual(width);
			}
		},
	);

	it('are each under an id and a label of their own', () => {
		expect(new Set(SYMBOLS.map(({ id }) => id)).size).toBe(SYMBOLS.length);
		expect(new Set(SYMBOLS.map(({ label }) => label)).size).toBe(SYMBOLS.length);
	});

	it('are none for one this app lacks', () => {
		expect(flagSymbolArt('toaster')).toBeUndefined();
		expect(flagSymbolArt('constructor')).toBeUndefined();
	});
});

describe('a flag’s colors', () => {
	it('are the style’s own in every style and scheme, each with a name', () => {
		for (const style of STYLE_PACKS) {
			for (const color of flagColors(style)) {
				expect(flagColorName(color)).toMatch(/^[A-Z]/);
				for (const scheme of SCHEMES)
					expect(flagColorHex(color, style, scheme)).toMatch(/^#[0-9a-f]{6}$/);
			}
			// A color from a style with more of them is still drawn.
			expect(flagColorHex(60, style, 'light')).toMatch(/^#[0-9a-f]{6}$/);
		}
	});
});

describe('a flag made at random', () => {
	it('never sets two of its colors alike, nor a symbol in a color it lies on', () => {
		for (const look of looks) {
			const shown = [look.color, look.flag.second, look.flag.third];
			expect(new Set(shown).size).toBe(3);
			const { symbol } = look.flag;
			if (!symbol) continue;
			expect(shown.slice(0, flagLayout(look.flag.layout).colors)).not.toContain(symbol.color);
			for (const field of shown.slice(0, 1)) {
				const [ink, ground] = [symbol.color, field].map((each) =>
					rgbOf(flagColorHex(each, atlas, 'light')),
				);
				if (!ink || !ground) throw new Error('A color is missing');
				expect(contrast(ink, ground)).toBeGreaterThan(1.4);
			}
		}
	});

	it('is as often of bars, of columns and of diagonals, and bears no symbol more often than not', () => {
		for (const group of FLAG_LAYOUT_GROUPS) {
			const share = looks.filter(({ flag }) => layoutGroupOf(flag) === group).length / TRIES;
			expect(share, group).toBeGreaterThan(0.15);
			expect(share, group).toBeLessThan(0.25);
		}
		const bearing = looks.filter(({ flag }) => flag.symbol).length / TRIES;
		expect(bearing).toBeGreaterThan(0.25);
		expect(bearing).toBeLessThan(0.5);
	});

	it('is drawn, its symbol with it', () => {
		const bearing = looks.find(({ flag }) => flag.symbol && flag.layout === 'plain');
		if (!bearing) throw new Error('None bears a symbol on a plain field');
		const drawn = (art: typeof flagSymbolArt | undefined) =>
			flagPixels(flagDrawing(bearing, atlas, 'light', art)).join();
		expect(drawn(flagSymbolArt)).not.toBe(drawn(undefined));
	});
});

describe('the builder', () => {
	it('opens on the groups of what the flag has, and on the first for what it does not know', () => {
		expect(symbolGroupOf('ship')).toBe('objects');
		expect(symbolGroupOf('toaster')).toBe(FLAG_SYMBOL_GROUPS[0]?.id);
		expect(layoutGroupOf({ layout: 'saltire', second: 'white', third: 'black' })).toBe('cross');
	});

	it('colors a new symbol so that it is seen on every color the layout shows', () => {
		const look = {
			color: 1,
			flag: { layout: 'three-bars', second: 'white', third: 'black' } as const,
		};
		expect(symbolColorFor(look)).toBe(2);
		expect(symbolColorFor({ ...look, flag: { ...look.flag, layout: 'plain' } })).toBe('white');
	});
});
