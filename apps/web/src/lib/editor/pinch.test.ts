import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WHEEL_ZOOM_SENSITIVITY } from './config';
import { type GestureInput, Pinch, pinchesByGesture, TrackpadPinch } from './pinch';

describe('Pinch', () => {
	it('is no pinch with one finger: that finger is a press', () => {
		const pinch = new Pinch();
		expect(pinch.down(1, { x: 10, y: 10 })).toBe(false);
		expect(pinch.holds).toBe(false);
		expect(pinch.move(1, { x: 40, y: 10 })).toBeUndefined();
	});

	it('begins with a second finger, and zooms by the spread about the middle', () => {
		const pinch = new Pinch();
		pinch.down(1, { x: 100, y: 100 });
		expect(pinch.down(2, { x: 200, y: 100 })).toBe(true);
		expect(pinch.move(2, { x: 300, y: 100 })).toEqual({
			from: { x: 150, y: 100 },
			to: { x: 200, y: 100 },
			factor: 2,
		});
		expect(pinch.move(1, { x: 200, y: 100 })).toEqual({
			from: { x: 200, y: 100 },
			to: { x: 250, y: 100 },
			factor: 0.5,
		});
	});

	it('pans by the middle where the fingers move together', () => {
		const pinch = new Pinch();
		pinch.down(1, { x: 0, y: 0 });
		pinch.down(2, { x: 100, y: 0 });
		const step = pinch.move(1, { x: 0, y: 30 });
		expect(step?.from).toEqual({ x: 50, y: 0 });
		expect(step?.to).toEqual({ x: 50, y: 15 });
	});

	it('keeps a finger left down after the pinch from pressing, until every finger is lifted', () => {
		const pinch = new Pinch();
		pinch.down(1, { x: 0, y: 0 });
		pinch.down(2, { x: 100, y: 0 });
		pinch.up(2);
		expect(pinch.holds).toBe(true);
		expect(pinch.move(1, { x: 50, y: 50 })).toBeUndefined();
		pinch.up(1);
		expect(pinch.holds).toBe(false);
		expect(pinch.down(3, { x: 0, y: 0 })).toBe(false);
	});

	it('takes a third finger into no pinch, and pinches on with the first two', () => {
		const pinch = new Pinch();
		pinch.down(1, { x: 0, y: 0 });
		pinch.down(2, { x: 100, y: 0 });
		expect(pinch.down(3, { x: 50, y: 50 })).toBe(false);
		expect(pinch.move(3, { x: 60, y: 60 })).toBeUndefined();
		expect(pinch.move(2, { x: 200, y: 0 })?.factor).toBe(2);
	});

	it('zooms nothing where the fingers meet, rather than by a spread of none', () => {
		const pinch = new Pinch();
		pinch.down(1, { x: 50, y: 50 });
		pinch.down(2, { x: 50, y: 50 });
		expect(pinch.move(2, { x: 80, y: 50 })?.factor).toBe(1);
	});

	it('zooms by the spread the fingers end at, whatever way they got there', () => {
		const point = fc.record({
			x: fc.integer({ min: 0, max: 1000 }),
			y: fc.integer({ min: 0, max: 1000 }),
		});
		fc.assert(
			fc.property(
				point,
				point,
				fc.array(fc.tuple(fc.boolean(), point), { minLength: 1, maxLength: 20 }),
				(a, b, moves) => {
					fc.pre(Math.hypot(a.x - b.x, a.y - b.y) >= 1);
					const pinch = new Pinch();
					pinch.down(1, a);
					pinch.down(2, b);
					const at = { 1: a, 2: b };
					let zoomed = 1;
					for (const [first, to] of moves) {
						const id = first ? 1 : 2;
						const other = at[first ? 2 : 1];
						if (Math.hypot(to.x - other.x, to.y - other.y) < 1) continue;
						zoomed *= pinch.move(id, to)?.factor ?? Number.NaN;
						at[id] = to;
					}
					const spread = (p: { x: number; y: number }, q: { x: number; y: number }) =>
						Math.hypot(p.x - q.x, p.y - q.y);
					expect(zoomed).toBeCloseTo(spread(at[1], at[2]) / spread(a, b), 6);
				},
			),
		);
	});
});

describe('a pinch on a trackpad in Safari', () => {
	afterEach(() => vi.unstubAllGlobals());
	const told = (type: string, scale: number): GestureInput => ({
		type,
		scale,
		clientX: 0,
		clientY: 0,
	});
	const scales = fc.array(fc.double({ min: 0.2, max: 5, noNaN: true }), {
		minLength: 1,
		maxLength: 20,
	});

	// Chrome turns the wheel by 100 pixels times the logarithm of how much each event spreads the fingers.
	it('zooms as far as the same pinch does in Chrome, however its events divide it', () => {
		fc.assert(
			fc.property(scales, (events) => {
				const pinch = new TrackpadPinch();
				let factor = pinch.factor(told('gesturestart', 1));
				for (const scale of events) factor *= pinch.factor(told('gesturechange', scale));
				const wheeledPx = -100 * Math.log(events.at(-1) ?? 1);
				expect(factor).toBeCloseTo(Math.exp(-wheeledPx * WHEEL_ZOOM_SENSITIVITY));
			}),
		);
	});

	it('zooms nothing as it begins, wherever the last one ended', () => {
		const pinch = new TrackpadPinch();
		pinch.factor(told('gesturechange', 3));
		expect(pinch.factor(told('gesturestart', 1))).toBe(1);
	});

	it('is listened for in Safari on a Mac alone: an iPad’s fingers are followed as they touch', () => {
		vi.stubGlobal('navigator', { maxTouchPoints: 0 });
		expect(pinchesByGesture()).toBe(false);
		vi.stubGlobal('GestureEvent', Event);
		expect(pinchesByGesture()).toBe(true);
		vi.stubGlobal('navigator', { maxTouchPoints: 5 });
		expect(pinchesByGesture()).toBe(false);
	});
});
