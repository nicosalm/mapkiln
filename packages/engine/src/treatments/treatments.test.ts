import { type AreaTreatment, inkStyle } from '@map/packs';
import type { Ring } from '@map/scene';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { legibleMark, rendererFor } from './index';
import { treeShape } from './trees';
import type { Point } from './types';

const METERS_PER_MM = 10_000;
/** No glyph reaches farther from its site than this, in mm. */
const MAX_GLYPH_REACH_MM = 8;
/** Shade vertices on the body's own outline count as inside within this tolerance, in meters. */
const ON_OUTLINE_M = 1e-6;

const treatments: [string, AreaTreatment][] = Object.entries(inkStyle.cover);

const hash = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });
const unit = fc.double({ min: 0, max: 1, noNaN: true });

function points(ring: Ring): Point[] {
	const out: Point[] = [];
	for (let i = 0; i + 1 < ring.length; i += 2) out.push([ring[i] ?? 0, ring[i + 1] ?? 0]);
	return out;
}

function insidePolygon(polygon: readonly Point[], [x, y]: Point): boolean {
	let inside = false;
	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const [xi = 0, yi = 0] = polygon[i] ?? [];
		const [xj = 0, yj = 0] = polygon[j] ?? [];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

function distanceToOutline(polygon: readonly Point[], [x, y]: Point): number {
	let best = Number.POSITIVE_INFINITY;
	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const [ax = 0, ay = 0] = polygon[j] ?? [];
		const [bx = 0, by = 0] = polygon[i] ?? [];
		const dx = bx - ax;
		const dy = by - ay;
		const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
		best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
	}
	return best;
}

describe.each(treatments)('%s treatment', (_name, treatment) => {
	const renderer = rendererFor(treatment);
	const site = fc.record({
		x: fc.integer({ min: -1_000_000, max: 1_000_000 }),
		y: fc.integer({ min: -1_000_000, max: 1_000_000 }),
		id: fc.constant('0:0:0'),
		hash,
		scale: fc.double({ min: renderer.minScale, max: 1, noNaN: true }),
	});
	const lineWidthMm = renderer.lineWidthMm(treatment);

	it('draws finite, compact, deterministic glyphs', () => {
		fc.assert(
			fc.property(site, (s) => {
				const mark = renderer.mark(s, treatment, METERS_PER_MM);
				expect(renderer.mark(s, treatment, METERS_PER_MM)).toEqual(mark);
				expect(mark.lines.length).toBeGreaterThan(0);
				const rings = [...(mark.body ? [mark.body] : []), ...(mark.shade ?? []), ...mark.lines];
				for (const ring of rings) {
					expect(ring.length).toBeGreaterThanOrEqual(4);
					for (const [x, y] of points(ring)) {
						const dx = (x - s.x) / METERS_PER_MM;
						const dy = (y - s.y) / METERS_PER_MM;
						expect(Number.isFinite(dx) && Number.isFinite(dy)).toBe(true);
						expect(Math.abs(dx)).toBeLessThan(MAX_GLYPH_REACH_MM);
						expect(Math.abs(dy)).toBeLessThan(MAX_GLYPH_REACH_MM);
					}
				}
			}),
			{ numRuns: 200 },
		);
	});

	it('keeps every shaded face within the glyph it shades', () => {
		fc.assert(
			fc.property(site, (s) => {
				const mark = renderer.mark(s, treatment, METERS_PER_MM);
				if (!mark.body) return;
				const body = points(mark.body);
				for (const face of mark.shade ?? []) {
					for (const point of points(face)) {
						const inside =
							insidePolygon(body, point) || distanceToOutline(body, point) <= ON_OUTLINE_M;
						expect(inside).toBe(true);
					}
				}
			}),
			{ numRuns: 200 },
		);
	});

	it('never draws a stroke so short it would show as a dot', () => {
		fc.assert(
			fc.property(site, (s) => {
				const mark = legibleMark(renderer, treatment, s, METERS_PER_MM);
				expect(mark.lines.length).toBeGreaterThan(0);
				for (const line of mark.lines) {
					const at = points(line);
					let lengthMm = 0;
					for (let i = 1; i < at.length; i++) {
						const [ax = 0, ay = 0] = at[i - 1] ?? [];
						const [bx = 0, by = 0] = at[i] ?? [];
						lengthMm += Math.hypot(bx - ax, by - ay) / METERS_PER_MM;
					}
					expect(lengthMm).toBeGreaterThan(lineWidthMm * 2);
				}
			}),
			{ numRuns: 200 },
		);
	});

	it('asks for spacing no finer than it declares', () => {
		fc.assert(
			fc.property(fc.double({ min: 0, max: 20, noNaN: true }), unit, (insideMm, size) => {
				const scale = renderer.minScale + (1 - renderer.minScale) * size;
				const spacing = renderer.spacingMm(treatment, {
					x: 0,
					y: 0,
					insideMm,
					scale,
					metersPerMm: METERS_PER_MM,
					seed: 3,
				});
				expect(spacing).toBeGreaterThanOrEqual(renderer.finestSpacingMm(treatment) - 1e-9);
			}),
		);
	});
});

describe('shadows sit on the side away from the light', () => {
	it('shades a crown as a crescent on its lower right', () => {
		const params = inkStyle.cover.forest;
		if (params?.kind !== 'trees') throw new Error('Ink draws forest as trees');
		fc.assert(
			fc.property(hash, (h) => {
				const { crown, shadow } = treeShape(params, 1, h);
				expect(shadow.length).toBeGreaterThan(3);
				const xs = crown.map(([x]) => x);
				const ys = crown.map(([, y]) => y);
				const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
				const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
				const shadeX = shadow.reduce((sum, [x]) => sum + x, 0) / shadow.length;
				const shadeY = shadow.reduce((sum, [, y]) => sum + y, 0) / shadow.length;
				expect(shadeX).toBeGreaterThan(cx);
				expect(shadeY).toBeGreaterThan(cy);
			}),
		);
	});
});
