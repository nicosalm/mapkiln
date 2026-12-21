import { describe, expect, it } from 'vitest';
import { EMBER, EMBER_FILLS } from './ember-frames';
import { pixelRuns } from './pixel-runs';

const EMPTY = '.';
const EYE = 'K';
const GLINT = 'H';
const SWAY_FRAMES = 4;

const frames = [...EMBER.sway, EMBER.blink];
const pixels = (rows: readonly string[]) =>
	rows.flatMap((row, y) => [...row].map((pixel, x) => ({ x, y, pixel })));

describe('the mascot’s frames', () => {
	it('sways through four frames of one size, with a fifth to blink', () => {
		expect(EMBER.sway).toHaveLength(SWAY_FRAMES);
		const [first] = EMBER.sway;
		for (const frame of frames) {
			expect(frame).toHaveLength(first?.length ?? 0);
			for (const row of frame) expect(row).toHaveLength(first?.[0]?.length ?? 0);
		}
	});

	it('draws every pixel in a color of its own palette', () => {
		for (const frame of frames) {
			for (const { pixel } of pixels(frame)) {
				if (pixel !== EMPTY) expect(EMBER_FILLS[pixel], pixel).toBeDefined();
			}
		}
	});

	it('stands on the same base in every frame, so it never hops on the footer’s line', () => {
		const bases = frames.map((frame) => frame.at(-1));
		expect(new Set(bases).size).toBe(1);
	});

	it('blinks by shutting its eyes and nothing else: its glints go, and its eyes close to a line', () => {
		const [first] = EMBER.sway;
		const open = pixels(first ?? []);
		const shut = pixels(EMBER.blink);
		open.forEach((cell, i) => {
			const other = shut[i];
			if (cell.pixel !== EYE && cell.pixel !== GLINT) expect(other?.pixel).toBe(cell.pixel);
		});
		expect(shut.some(({ pixel }) => pixel === GLINT)).toBe(false);
		expect(shut.filter(({ pixel }) => pixel === EYE).length).toBeLessThan(
			open.filter(({ pixel }) => pixel === EYE || pixel === GLINT).length,
		);
	});

	it('is drawn in runs that cover each of its pixels once and nothing else', () => {
		for (const frame of frames) {
			const covered = new Set<string>();
			for (const run of pixelRuns(frame, EMBER_FILLS)) {
				for (let x = run.x; x < run.x + run.width; x++) {
					const key = `${x},${run.y}`;
					expect(covered.has(key)).toBe(false);
					covered.add(key);
					expect(EMBER_FILLS[frame[run.y]?.[x] ?? EMPTY]).toBe(run.fill);
				}
			}
			const drawn = pixels(frame).filter(({ pixel }) => pixel !== EMPTY);
			expect(covered.size).toBe(drawn.length);
		}
	});
});
