import { inkStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { echoLines } from './echo';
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

	it('keeps distant islands separate', () => {
		const lines = echoLines(islandsWithGap(50), inkStyle.echoLines, options);
		for (const rings of lines) expect(rings).toHaveLength(2);
	});

	it('merges the outer lines of nearby islands', () => {
		const outermost = inkStyle.echoLines.at(-1);
		if (!outermost) throw new Error('style has no echo lines');
		const lines = echoLines(islandsWithGap(outermost.offsetMm), inkStyle.echoLines, options);
		expect(lines.at(-1)).toHaveLength(1);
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
