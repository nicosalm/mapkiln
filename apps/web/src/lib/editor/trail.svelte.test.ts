import { describe, expect, it } from 'vitest';
import { StrokeTrail } from './trail.svelte';

const ring = (at: number) => Float64Array.from([at, 0, at + 1, 0, at + 1, 1]);

describe('the stroke trail', () => {
	it('shows a stroke while it is drawn, and until the map shows it', () => {
		const trail = new StrokeTrail();
		expect(trail.rings).toBeUndefined();
		trail.draw([ring(0)]);
		trail.draw([ring(0), ring(1)]);
		expect(trail.rings).toEqual([ring(0), ring(1)]);
		trail.release(4);
		trail.shown(3);
		expect(trail.rings).toEqual([ring(0), ring(1)]);
		trail.shown(4);
		expect(trail.rings).toBeUndefined();
	});

	it('drops an abandoned stroke at once', () => {
		const trail = new StrokeTrail();
		trail.draw([ring(0)]);
		trail.cancel();
		expect(trail.rings).toBeUndefined();
	});

	// Regression: starting a stroke while the last was still awaited wiped the last one's
	// trail, and when its result landed the new stroke's trail vanished mid-drag.
	it('keeps a released stroke and a new one apart while the map catches up', () => {
		const trail = new StrokeTrail();
		trail.draw([ring(0)]);
		trail.release(1);
		trail.draw([ring(5)]);
		expect(trail.rings).toEqual([ring(0), ring(5)]);
		// The first stroke's result arrives while the second is being drawn.
		trail.shown(1);
		expect(trail.rings).toEqual([ring(5)]);
		trail.release(2);
		expect(trail.rings).toEqual([ring(5)]);
		trail.shown(2);
		expect(trail.rings).toBeUndefined();
	});

	it('waits for the newest of several released strokes', () => {
		const trail = new StrokeTrail();
		trail.draw([ring(0)]);
		trail.release(1);
		trail.draw([ring(5)]);
		trail.release(2);
		trail.shown(1);
		expect(trail.rings).toEqual([ring(0), ring(5)]);
		trail.shown(2);
		expect(trail.rings).toBeUndefined();
	});

	it('hands a stroke let go to whoever shows it until it is painted, and takes it back to hold', () => {
		const trail = new StrokeTrail();
		trail.draw([ring(0)]);
		const taken = trail.take();
		expect(taken).toEqual([ring(0)]);
		expect(trail.rings).toBeUndefined();
		expect(trail.take()).toEqual([]);
		// Painted some time later, it is held like any stroke let go, beside those still awaited.
		trail.draw([ring(5)]);
		trail.release(1);
		trail.hold(taken, 2);
		expect(trail.rings).toEqual([ring(5), ring(0)]);
		trail.shown(1);
		expect(trail.rings).toEqual([ring(5), ring(0)]);
		trail.shown(2);
		expect(trail.rings).toBeUndefined();
		trail.hold([], 3);
		expect(trail.rings).toBeUndefined();
	});

	it('abandoning a new stroke leaves the released one in view', () => {
		const trail = new StrokeTrail();
		trail.draw([ring(0)]);
		trail.release(1);
		trail.draw([ring(5)]);
		trail.cancel();
		expect(trail.rings).toEqual([ring(0)]);
	});
});
