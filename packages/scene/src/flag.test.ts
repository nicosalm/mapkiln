import { describe, expect, it } from 'vitest';
import {
	FLAG,
	FLAG_ARRANGEMENTS,
	FLAG_LAYOUT_GROUPS,
	FLAG_LAYOUTS,
	type FlagRgb,
	type FlagSymbolArt,
	flagLayout,
	flagPixels,
} from './flag';

const { width: W, height: H } = FLAG;
const COLORS: readonly [FlagRgb, FlagRgb, FlagRgb] = [
	[200, 40, 60],
	[246, 244, 238],
	[40, 90, 200],
];
/** A symbol as large as they come, solid. */
const block = (width: number, height: number) =>
	Array.from({ length: height }, () => '#'.repeat(width));
const ART: FlagSymbolArt = { large: block(52, 48), small: block(27, 25) };
const INK: FlagRgb = [250, 200, 20];
const LEAST_SHARE = 0.03;

const painted = (layout: string) => {
	const { at } = flagLayout(layout);
	return Array.from({ length: W * H }, (_, i) => at(i % W, Math.floor(i / W)));
};
const pixelAt = (pixels: Uint8ClampedArray, x: number, y: number) => [
	...pixels.slice((y * W + x) * 4, (y * W + x) * 4 + 4),
];

describe('flag layouts', () => {
	it.each(FLAG_LAYOUTS)('$id shows every color it says it does, and no other', ({ id, colors }) => {
		const shown = painted(id);
		for (let color = 0; color < 3; color++) {
			const share = shown.filter((each) => each === color).length / shown.length;
			if (color < colors) expect(share).toBeGreaterThan(LEAST_SHARE);
			else expect(share).toBe(0);
		}
	});

	it('are each a design of its own, under an id and a name of its own', () => {
		const all = FLAG_LAYOUTS.length;
		expect(new Set(FLAG_LAYOUTS.map(({ id }) => painted(id).join(''))).size).toBe(all);
		expect(new Set(FLAG_LAYOUTS.map(({ id }) => id)).size).toBe(all);
		expect(new Set(FLAG_LAYOUTS.map(({ label }) => label)).size).toBe(all);
	});

	it('offer as much choice of bars, columns and diagonals as of anything', () => {
		for (const group of FLAG_LAYOUT_GROUPS) {
			const own = FLAG_LAYOUTS.filter((layout) => layout.group === group);
			expect(own.length, group).toBeGreaterThanOrEqual(6);
		}
	});

	it('draw one this app does not know plain', () => {
		expect(flagLayout('from-a-newer-app').id).toBe('plain');
		expect(flagLayout('constructor').id).toBe('plain');
	});
});

describe('a flag’s pixels', () => {
	it('are its layout’s colors, all of them opaque', () => {
		const pixels = flagPixels({ layout: 'three-bars', colors: COLORS });
		expect(pixelAt(pixels, 5, 2)).toEqual([...COLORS[0], 255]);
		expect(pixelAt(pixels, 5, H / 2)).toEqual([...COLORS[1], 255]);
		expect(pixelAt(pixels, 5, H - 2)).toEqual([...COLORS[2], 255]);
	});

	it.each(FLAG_ARRANGEMENTS)('hold the largest symbol whole, arranged $id', ({ id, at }) => {
		const symbol = { art: ART, color: INK, arrangement: id };
		const pixels = flagPixels({ layout: 'plain', colors: COLORS, symbol });
		let inked = 0;
		for (let i = 0; i < pixels.length; i += 4) if (pixels[i] === INK[0]) inked += 1;
		const areaOf = (rows: readonly string[]) => rows.length * (rows[0]?.length ?? 0);
		expect(inked).toBe(at.reduce((sum, { size }) => sum + areaOf(ART[size]), 0));
	});

	it('set a symbol off with a line where it crosses more than one color, and not on a plain field', () => {
		const symbol = { art: ART, color: INK, arrangement: 'one' };
		const beside = [W / 2 - 27, H / 2] as const;
		const plain = flagPixels({ layout: 'plain', colors: COLORS, symbol });
		expect(pixelAt(plain, ...beside)).toEqual([...COLORS[0], 255]);
		const barred = flagPixels({ layout: 'two-bars', colors: COLORS, symbol });
		expect(pixelAt(barred, ...beside)).not.toEqual([...COLORS[1], 255]);
	});

	it('are only darkened by the cloth’s folds, never recolored or let through', () => {
		const flat = flagPixels({ layout: 'quarters', colors: COLORS });
		const cloth = flagPixels({ layout: 'quarters', colors: COLORS }, true);
		let shaded = 0;
		for (let i = 0; i < flat.length; i += 4) {
			for (let k = 0; k < 3; k++) expect(cloth[i + k]).toBeLessThanOrEqual(flat[i + k] ?? 0);
			expect(cloth[i + 3]).toBe(255);
			if (cloth[i] !== flat[i]) shaded += 1;
		}
		expect(shaded / (W * H)).toBeGreaterThan(0.1);
		expect(shaded / (W * H)).toBeLessThan(0.5);
	});
});
