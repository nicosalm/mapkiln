import { WHEEL_ZOOM_SENSITIVITY, ZOOM_STEP } from './config';
import type { InputDevice } from './input-device';
import { isMac } from './shortcuts';
import type { Point } from './view';

/**
 * What is read of a wheel event. Every browser gives `wheelDeltaY`, though it is no standard. Only
 * Chrome gives `momentum` so far: whether a swipe goes on by itself, the fingers lifted.
 */
export type WheelInput = Pick<
	WheelEvent,
	'ctrlKey' | 'metaKey' | 'deltaMode' | 'deltaX' | 'deltaY' | 'DOM_DELTA_PIXEL' | 'timeStamp'
> & { readonly wheelDeltaY?: number; readonly momentum?: boolean };

/** What the wheel does to the map: pans it by so many pixels, or brings it `factor` times closer. */
export type WheelStep =
	| { kind: 'pan'; byPx: Point }
	| {
			kind: 'zoom';
			factor: number;
			/** Whether a pinch, Ctrl or Command asked for it. A mouse's wheel zooms unasked. */
			asked: boolean;
	  };

/** Once nothing is heard of the wheel for this long, what turns it next is judged afresh. */
const REST_MS = 400;
/** A trackpad's events are made no closer together than this. Any that are told so came late. */
const LEAST_MS = 8;
/** A swipe that coasts slows evenly. Fingers change its pace by more than this many times at once. */
const ABRUPT = 5;
/** A line of a mouse's wheel, as Firefox counts it, in the pixels other browsers give. */
const LINE_PX = 40;
/** What `wheelDeltaY` counts for a notch of a mouse's wheel. */
const NOTCH = 120;
/** Away from a Mac, a notch goes at least this far at once. */
const NOTCH_LEAST_PX = 50;

/** What gives a notch of a mouse's wheel away, where it is told in pixels as a swipe is. */
const NOTCH_SIGNS = {
	/** Firefox tells a mouse's wheel in lines, and an iPad tells every swipe and turn alike. */
	none: () => false,
	/** Safari gives a trackpad whole pixels, and a mouse's wheel fractions of one. */
	fraction: ({ deltaY }: WheelInput) => !Number.isInteger(deltaY),
	/**
	 * Chrome counts the notches in `wheelDeltaY`. It scales the count with a page zoomed in the
	 * browser, and cuts it to a whole number.
	 */
	count: ({ wheelDeltaY = 0 }: WheelInput) => {
		const counted = Math.abs(wheelDeltaY);
		const notches = Math.round((counted * devicePixelRatio) / NOTCH);
		return notches > 0 && counted === Math.trunc((notches * NOTCH) / devicePixelRatio);
	},
	/** Away from a Mac, a notch goes far at once, where a swipe begins with a few pixels. */
	leap: ({ deltaY }: WheelInput) => Number.isInteger(deltaY) && Math.abs(deltaY) >= NOTCH_LEAST_PX,
};

function signHere(): keyof typeof NOTCH_SIGNS {
	const { vendor, maxTouchPoints } = navigator;
	if (vendor === '') return 'none';
	if (!isMac()) return 'leap';
	if (!vendor.startsWith('Apple')) return 'count';
	// An iPad says that it is a Mac, but no Mac has a touch screen.
	return maxTouchPoints === 0 ? 'fraction' : 'none';
}

/**
 * The wheel over the map (PLAN D165). Two fingers on a trackpad pan the map and a mouse's wheel
 * zooms it; a pinch zooms it, and either does with Ctrl or Command held. Which it is holds until the
 * wheel rests, for in the middle of a swipe an event can look like a mouse's.
 */
export class Wheel {
	/** Whether the Ctrl key itself is down. A pinch comes as a wheel that says so with the key up. */
	ctrlDown = false;
	readonly #signOf = NOTCH_SIGNS[signHere()];
	#lastMs = Number.NEGATIVE_INFINITY;
	/** Whether a mouse's wheel is turning: it has given nothing but notches since it last rested. */
	#notched = false;
	/** Whether Ctrl or Command was held when the fingers last drove the swipe. */
	#held = false;
	/** The slowest it has gone since its pace last changed abruptly, in pixels a millisecond. */
	#slowest = Number.POSITIVE_INFINITY;

	/**
	 * What an event does to the map, turned by this device. Every one is to be asked about, as each
	 * is judged by the last.
	 */
	turn(event: WheelInput, device: InputDevice = 'automatic'): WheelStep {
		// Asked before the distances, which Firefox otherwise gives in pixels, whatever turned.
		const inLines = event.deltaMode !== event.DOM_DELTA_PIXEL;
		const unitPx = inLines ? LINE_PX : 1;
		const xPx = event.deltaX * unitPx;
		const yPx = event.deltaY * unitPx;
		const factor = Math.exp(-yPx * WHEEL_ZOOM_SENSITIVITY);
		// Let go where the page could not hear of it.
		if (!event.ctrlKey) this.ctrlDown = false;
		// A pinch, which may come while the map still coasts.
		else if (!this.ctrlDown) return { kind: 'zoom', factor, asked: true };

		const sinceMs = Math.max(event.timeStamp - this.#lastMs, LEAST_MS);
		const rested = sinceMs > REST_MS;
		this.#lastMs = event.timeStamp;
		if (rested) {
			this.#held = false;
			this.#slowest = Number.POSITIVE_INFINITY;
		}
		const upright = event.deltaX === 0 && event.deltaY !== 0;
		const isNotch = upright && !event.momentum && (inLines || this.#signOf(event));
		this.#notched = (rested || this.#notched) && isNotch;
		if (this.#driven(event, Math.hypot(xPx, yPx) / sinceMs))
			this.#held = event.ctrlKey || event.metaKey;

		if (this.#held) return { kind: 'zoom', factor, asked: true };
		const byMouse =
			device === 'automatic' ? this.#notched : device === 'mouse' && event.deltaY !== 0;
		if (byMouse) {
			// A Mac speeds a wheel up as it is turned: no notch zooms by more than a press of + or -.
			const atMost = Math.min(ZOOM_STEP, Math.max(1 / ZOOM_STEP, factor));
			return { kind: 'zoom', factor: atMost, asked: false };
		}
		return { kind: 'pan', byPx: { x: -xPx, y: -yPx } };
	}

	/**
	 * Whether fingers drive the swipe, which otherwise coasts. The events left of one say that a key
	 * is held if it is pressed only then, as for an undo, and that asks for no zoom.
	 */
	#driven({ momentum }: WheelInput, pace: number): boolean {
		if (momentum !== undefined) return !momentum;
		const abrupt = pace > this.#slowest * ABRUPT || pace < this.#slowest / ABRUPT;
		this.#slowest = abrupt ? pace : Math.min(this.#slowest, pace);
		return abrupt;
	}
}
