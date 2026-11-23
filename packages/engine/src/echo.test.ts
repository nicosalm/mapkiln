import { inkStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { EchoCache, echoLines } from './echo';
import { foldSurface } from './surface';
import { circle, FRAME, METERS_PER_MM, op } from './test-fixtures';

const RADIUS = 100_000;
const options = {
	frame: FRAME,
	metersPerMm: METERS_PER_MM,
	wobbleMm: inkStyle.echoWobbleMm,
	wobbleWavelengthMm: inkStyle.echoWobbleWavelengthMm,
	simplifyMm: inkStyle.echoSimplifyMm,
};

function islandsWithGap(gapMm: number) {
	const gap = gapMm * METERS_PER_MM;
	return foldSurface([op(circle(0, 0, RADIUS)), op(circle(RADIUS * 2 + gap, 0, RADIUS))], FRAME);
}

describe('echoLines', () => {
	it('produces one set of rings per style line', () => {
		const lines = echoLines(islandsWithGap(50), inkStyle.echoLines, options);
		expect(lines).toHaveLength(inkStyle.echoLines.length);
	});

	it('merges the outer lines of nearby islands', () => {
		const outermost = inkStyle.echoLines.at(-1);
		if (!outermost) throw new Error('style has no echo lines');
		const gapMm = outermost.offsetMm;
		const lines = echoLines(islandsWithGap(gapMm), inkStyle.echoLines, options);
		const midX = RADIUS + (gapMm * METERS_PER_MM) / 2;
		const clearance = (outermost.offsetMm / 2) * METERS_PER_MM;
		for (const ring of lines.at(-1) ?? []) {
			for (let i = 0; i < ring.length; i += 2) {
				expect(Math.hypot((ring[i] ?? 0) - midX, ring[i + 1] ?? 0)).toBeGreaterThan(clearance);
			}
		}
	});

	it('draws lines around each of two distant islands', () => {
		const lines = echoLines(islandsWithGap(50), inkStyle.echoLines, options);
		const farX = RADIUS * 2 + 50 * METERS_PER_MM;
		for (const rings of lines) {
			const xs = rings.flatMap((ring) => Array.from(ring).filter((_, i) => i % 2 === 0));
			expect(xs.some((x) => x < RADIUS)).toBe(true);
			expect(xs.some((x) => x > farX - RADIUS)).toBe(true);
		}
	});

	it('gives the same lines with a cache, and recomputes only nearby tiles', () => {
		const cache = new EchoCache();
		const land = islandsWithGap(50);
		expect(echoLines(land, inkStyle.echoLines, options, cache)).toEqual(
			echoLines(land, inkStyle.echoLines, options),
		);
		const before = cache.computed;
		echoLines(land, inkStyle.echoLines, options, cache);
		expect(cache.computed).toBe(before);
	});

	it('sits outside the land', () => {
		const lines = echoLines(islandsWithGap(50), inkStyle.echoLines, options);
		for (const ring of lines.flat()) {
			for (let i = 0; i < ring.length; i += 2) {
				const x = ring[i] ?? 0;
				const y = ring[i + 1] ?? 0;
				const insideFirst = Math.hypot(x, y) < RADIUS;
				expect(insideFirst).toBe(false);
			}
		}
	});
});
