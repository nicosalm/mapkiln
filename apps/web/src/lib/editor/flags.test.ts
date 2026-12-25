import { FLAG_SYMBOL_GROUPS, STYLE_PACKS } from '@map/packs';
import { flagSymbolArt } from '@map/packs/flag-symbols';
import { FLAG_LAYOUT_GROUPS, flagLayout, flagPixels } from '@map/scene';
import { apart } from '@map/shared/color-vision';
import { describe, expect, it } from 'vitest';
import { rgbOf } from '../theme/contrast';
import {
	firstOf,
	flagColorHex,
	flagColors,
	flagDrawing,
	isSeenOn,
	layoutGroupOf,
	PLAIN_FLAG,
	randomLook,
	realmColors,
	sameFlag,
	symbolColorFor,
	symbolGroupOf,
	withFirst,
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
const looks = Array.from({ length: TRIES }, (_, seed) =>
	randomLook({ color: 1 + (seed % 8), flag: PLAIN_FLAG }, atlas, numbers(seed * 7_919)),
);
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
	/** Two colors this far apart in OKLab, times 100, are told apart at a glance. */
	const AT_A_GLANCE = 6.5;
	const REALM_ROW = 10;

	it.each(STYLE_PACKS.flatMap((style) => SCHEMES.map((scheme) => ({ style, scheme }))))(
		'are the realm colors, white and black, then twenty more, in $style.id by $scheme',
		({ style, scheme }) => {
			const offered = flagColors(style, scheme);
			expect(offered).toHaveLength(30);
			expect(new Set(offered.map(({ name }) => name)).size).toBe(30);
			expect(offered.slice(0, REALM_ROW).map(({ color }) => color)).toEqual([
				...realmColors(style, scheme).map(({ color }) => color),
				'white',
				'black',
			]);
			for (const [index, one] of offered.entries()) {
				expect(one.hex).toBe(flagColorHex(one.color, style, scheme));
				// The realm colors are held apart as they lie on the map, by the styles' own tests.
				for (const other of offered.slice(Math.max(index + 1, REALM_ROW)))
					expect(
						apart('normal', rgbOf(one.hex), rgbOf(other.hex)),
						`${one.name} and ${other.name}`,
					).toBeGreaterThan(AT_A_GLANCE);
			}
		},
	);

	it('are drawn where they come from a style with more of them', () => {
		expect(flagColorHex(60, atlas, 'light')).toMatch(/^#[0-9a-f]{6}$/);
	});

	it('begin with the realm’s: a realm color is given to both, and any other to the flag alone', () => {
		const plain = { color: 1, flag: PLAIN_FLAG };
		expect(firstOf(plain)).toBe(1);
		const red = withFirst(plain, '#ce2324');
		expect([red.color, firstOf(red)]).toEqual([1, '#ce2324']);
		const teal = withFirst(red, 4);
		expect([teal.color, firstOf(teal)]).toEqual([4, 4]);
		expect(sameFlag(teal.flag, PLAIN_FLAG)).toBe(true);
	});
});

describe('a flag made at random', () => {
	it('keeps its realm’s color, and a first color of its own', () => {
		for (const [seed, look] of looks.entries()) {
			expect(look.color).toBe(1 + (seed % 8));
			expect(look.flag.first).toBeUndefined();
		}
		const own = { color: 3, flag: { ...PLAIN_FLAG, first: '#ce2324' as const } };
		expect(randomLook(own, atlas, numbers(5))).toMatchObject({
			color: 3,
			flag: { first: '#ce2324' },
		});
	});

	it('never sets two of its colors alike, nor a symbol in a color not seen on its first', () => {
		for (const look of looks) {
			const { second, third, symbol } = look.flag;
			expect(new Set([firstOf(look), second, third]).size).toBe(3);
			if (symbol && flagLayout(look.flag.layout).colors === 1)
				expect(isSeenOn(symbol.color, firstOf(look), atlas)).toBe(true);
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
		const flag = { layout: 'three-bars', second: 'white', third: '#ccd1d8' } as const;
		expect(symbolColorFor({ color: 1, flag }, atlas)).toBe('black');
		expect(symbolColorFor({ color: 1, flag: { ...flag, layout: 'plain' } }, atlas)).toBe('white');
		// Told by how it looks, not by what it is kept as.
		const pale = { ...flag, layout: 'plain', first: '#f6f4ef' } as const;
		expect(symbolColorFor({ color: 1, flag: pale }, atlas)).toBe('black');
	});
});
