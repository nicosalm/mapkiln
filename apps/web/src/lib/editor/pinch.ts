import { WHEEL_ZOOM_SENSITIVITY } from './config';
import type { Point } from './view';

/** How a pointer event names a finger. */
export const TOUCH = 'touch';

/** What two fingers did since they last moved: their middle travelled, and their spread grew by `factor`. */
export interface PinchStep {
	from: Point;
	to: Point;
	factor: number;
}

/** Fingers closer than this tell no spread apart, so they zoom nothing rather than leap. */
const LEAST_SPREAD_PX = 1;

const middleOf = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const spreadOf = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The fingers on the map (PLAN D94). One finger does what a press of the mouse does; a second
 * makes the two a pinch, which moves the map by their middle and zooms it by their spread. Once
 * a pinch begins, nothing the fingers do is a press until every one is lifted, so a finger left
 * down after the other never paints or pans on its own.
 */
export class Pinch {
	readonly #down = new Map<number, Point>();
	/** The two fingers of the pinch under way, in the order they came down. */
	#pair: [number, number] | undefined;

	/** Whether a pinch is under way, or ended with a finger of it still down. */
	get holds(): boolean {
		return this.#pair !== undefined;
	}

	/** A finger came down; whether it began a pinch. */
	down(pointerId: number, at: Point): boolean {
		this.#down.set(pointerId, at);
		if (this.#pair || this.#down.size !== 2) return false;
		const [first, second] = [...this.#down.keys()];
		if (first === undefined || second === undefined) return false;
		this.#pair = [first, second];
		return true;
	}

	/** A finger moved: how the pinch moves the map, if it is one of a pinch with both still down. */
	move(pointerId: number, at: Point): PinchStep | undefined {
		const before = this.#down.get(pointerId);
		if (!before) return undefined;
		this.#down.set(pointerId, at);
		if (!this.#pair?.includes(pointerId)) return undefined;
		const otherId = this.#pair[0] === pointerId ? this.#pair[1] : this.#pair[0];
		const other = this.#down.get(otherId);
		if (!other) return undefined;
		const spreadBefore = spreadOf(before, other);
		const spreadAfter = spreadOf(at, other);
		const factor =
			spreadBefore < LEAST_SPREAD_PX || spreadAfter < LEAST_SPREAD_PX
				? 1
				: spreadAfter / spreadBefore;
		return { from: middleOf(before, other), to: middleOf(at, other), factor };
	}

	/** A finger was lifted, or the browser took it. */
	up(pointerId: number): void {
		this.#down.delete(pointerId);
		if (this.#down.size === 0) this.#pair = undefined;
	}
}

/**
 * What Safari on a Mac gives of a pinch on a trackpad, where other browsers turn the wheel: events of
 * its own, which are no standard. It magnifies the whole page unless they are taken.
 */
export interface GestureInput {
	readonly type: string;
	/** How far apart the fingers are, as a share of where the pinch began. */
	readonly scale: number;
	readonly clientX: number;
	readonly clientY: number;
}

export const GESTURES = ['gesturestart', 'gesturechange', 'gestureend'] as const;

/** Whether a trackpad's pinch comes as those events. A touch screen's do too, and `Pinch` follows its fingers. */
export const pinchesByGesture = (): boolean =>
	'GestureEvent' in globalThis && navigator.maxTouchPoints === 0;

/** What Chrome and Firefox make of a pinch: the wheel turned this far each time it grows e times. */
const WHEELED_PX = 100;

/** A pinch in Safari, that zooms the map as far as the same pinch does in other browsers. */
export class TrackpadPinch {
	#scale = 1;

	/** How many times closer an event of it brings the map. */
	factor({ type, scale }: GestureInput): number {
		const before = type === 'gesturestart' ? scale : this.#scale;
		this.#scale = scale;
		return (scale / before) ** (WHEELED_PX * WHEEL_ZOOM_SENSITIVITY);
	}
}
