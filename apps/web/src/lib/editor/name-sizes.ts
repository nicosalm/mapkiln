// The sizes a name may be set at by hand (PLAN D85), each a share of the size its style gives it,
// and a peak's, of the size its place makes it: a step larger or smaller at a time, from half to
// twice its own.
import { LABEL_SIZE_SCALE } from '@map/engine';

/** The shares a name is sized in, smallest first: its own, one, among them. */
export const NAME_SCALES = [0.5, 0.6, 0.7, 0.85, 1, 1.15, 1.3, 1.5, 1.75, 2] as const;

const PERCENT = 100;

/**
 * The share a step larger (1) or smaller (-1) than `scale`: the next of `NAME_SCALES` beyond it,
 * so a share between two steps goes to the nearer one past it. Nothing past the largest or the
 * smallest `within` allows: a name's sizes by default, a peak's for a peak.
 */
export function nextScale(
	scale: number,
	step: 1 | -1,
	within: { least: number; most: number } = LABEL_SIZE_SCALE,
): number | undefined {
	const beyond = step > 0 ? NAME_SCALES.find((each) => each > scale) : undefined;
	const below = step < 0 ? NAME_SCALES.findLast((each) => each < scale) : undefined;
	const next = beyond ?? below;
	return next !== undefined && next >= within.least && next <= within.most ? next : undefined;
}

/** A share as it is shown: a whole percent. */
export function percentOf(scale: number): string {
	return `${Math.round(scale * PERCENT)}%`;
}
