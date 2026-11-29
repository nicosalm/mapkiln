// The sizes a thing is set at by hand, a step larger or smaller at a time, each a share of its
// own: a name's of the size its style gives it (PLAN D85), from half to twice it; a peak's of the
// size its place makes it (PLAN D102), from half to as large as it may grow, which for a small
// peak is many times its own.
import { LABEL_SIZE_SCALE, PEAK_SCALE } from '@map/engine';

/** The shares a name is sized in, smallest first: its own, one, among them. */
export const NAME_SCALES = [0.5, 0.6, 0.7, 0.85, 1, 1.15, 1.3, 1.5, 1.75, 2] as const;

/** The shares a peak is sized in: a name's, and on past them by steps that grow as it does. */
export const PEAK_SCALES = [...NAME_SCALES, 2.5, 3, 4, 5, 6, 8, 10, 12, 16] as const;

const PERCENT = 100;

/** How far a share may go, and the steps it goes by. */
export interface ScaleSteps {
	least: number;
	most: number;
	steps: readonly number[];
}

export const NAME_STEPS: ScaleSteps = { ...LABEL_SIZE_SCALE, steps: NAME_SCALES };

/** A peak's steps, up to as far as it may grow. */
export function peakSteps(mostScale: number): ScaleSteps {
	return {
		least: PEAK_SCALE.least,
		most: Math.min(PEAK_SCALE.most, mostScale),
		steps: PEAK_SCALES,
	};
}

/**
 * The share a step larger (1) or smaller (-1) than `scale`: the next step beyond it, so a share
 * between two steps goes to the nearer one past it, and the last step lands on the most or the
 * least there is room for. Nothing once there.
 */
export function nextScale(
	scale: number,
	step: 1 | -1,
	{ least, most, steps }: ScaleSteps = NAME_STEPS,
): number | undefined {
	if (step > 0) {
		if (scale >= most) return undefined;
		const beyond = steps.find((each) => each > scale);
		return beyond === undefined || beyond > most ? most : beyond;
	}
	if (scale <= least) return undefined;
	const below = steps.findLast((each) => each < scale);
	return below === undefined || below < least ? least : below;
}

/** A share as it is shown: a whole percent. */
export function percentOf(scale: number): string {
	return `${Math.round(scale * PERCENT)}%`;
}
