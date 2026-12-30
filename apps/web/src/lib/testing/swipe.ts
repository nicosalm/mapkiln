/** An event of a two-finger swipe, as a trackpad sends it. */
export interface SwipeEvent {
	deltaX: number;
	deltaY: number;
	timeStamp: number;
	/** Whether the fingers have been lifted, and the swipe goes on without them. */
	coasting: boolean;
}

export interface SwipeShape {
	/** How far each event of the fingers' goes, in pixels. */
	fingersPx: number[];
	/** How far they stray sideways, in pixels. */
	strayPx?: number;
	/** How much of an event's distance the next one keeps once they are lifted. */
	keeps?: number;
	/** 1 as the map moves up, -1 as it moves down. */
	direction?: 1 | -1;
	startMs?: number;
}

const FINGERS_EVERY_MS = 8;
const COASTS_EVERY_MS = 17;
/** The last events, a pixel each, come at half the pace. */
const LAST_EVENTS = 3;
/** A brisk swipe. */
export const BRISK_PX = [1, 7, 17, 56, 104, 156, 167, 175];

/**
 * A swipe up or down in the shape of those recorded on a Mac: the fingers speed up and stray
 * sideways, and once they are lifted it coasts on from the pace they left it at, dead straight, in
 * whole pixels and ever slower.
 */
export function swipe({
	fingersPx,
	strayPx = 3,
	keeps = 0.93,
	direction = 1,
	startMs = 0,
}: SwipeShape): SwipeEvent[] {
	let ms = startMs;
	const events = fingersPx.map((px, i) => {
		const event = {
			deltaX: i % 2 ? strayPx : 0,
			deltaY: px * direction,
			timeStamp: ms,
			coasting: false,
		};
		ms += FINGERS_EVERY_MS;
		return event;
	});
	const coast = (px: number, everyMs: number) => {
		ms += everyMs;
		events.push({ deltaX: 0, deltaY: px * direction, timeStamp: ms, coasting: true });
	};
	let px = Math.round(((fingersPx.at(-1) ?? 0) * COASTS_EVERY_MS) / FINGERS_EVERY_MS);
	while (px > 0) {
		coast(px, COASTS_EVERY_MS);
		px = Math.min(px - 1, Math.round(px * keeps));
	}
	for (let i = 0; i < LAST_EVENTS; i++) coast(1, COASTS_EVERY_MS * 2);
	return events;
}
