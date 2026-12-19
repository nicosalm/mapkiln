// The landing page's tour of what MapKiln does (`feature-tabs.svelte`): it goes through the
// features by itself, each panel saying how far through its own step it is, until a visitor takes
// control by choosing something.

/** One feature's step of the tour, as its panel sees it. */
export interface TourStep {
	/** Whether the tour goes on: no visitor has taken control, and motion is welcome. */
	readonly on: boolean;
	/** Whether the step's clock runs now: the tour goes on, the panel is in sight and the focus is elsewhere. */
	readonly running: boolean;
	/** How far through its step the panel is, from 0 to 1. At 1, while the tour runs, it moves on. */
	report(fraction: number): void;
	/** A visitor chose something in the panel: the tour ends where it is. */
	stop(): void;
}

/**
 * The most one frame advances a clock: a frame after the tab was hidden, or after a long stall,
 * moves it on by no more than a usual frame would.
 */
const MAX_FRAME_MS = 100;

/** Calls `step` with the time since the last frame on every frame, until the returned function is called. */
export function runClock(step: (deltaMs: number) => void): () => void {
	let last: number | undefined;
	let frame = requestAnimationFrame(function tick(now) {
		if (last !== undefined) step(Math.min(now - last, MAX_FRAME_MS));
		last = now;
		frame = requestAnimationFrame(tick);
	});
	return () => cancelAnimationFrame(frame);
}

const DURATION = /^(\d*\.?\d+)(ms|s)$/;
const MS_PER_S = 1000;

/** A motion duration from the design tokens (`--duration-dwell`), in milliseconds. */
export function durationMs(token: string): number {
	const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
	const match = DURATION.exec(value);
	if (!match) throw new Error(`${token} is not a duration: "${value}"`);
	const amount = Number(match[1]);
	return match[2] === 's' ? amount * MS_PER_S : amount;
}
