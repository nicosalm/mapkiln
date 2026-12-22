// A picture that pages through its stops (the climate view's latitudes, the styles), resting on
// each for `--duration-dwell`. On the tour it goes from the first stop to the last and then tells
// the tour it is done; off it, or once a visitor chooses a stop, it holds the stop shown.
import { durationMs } from '../../theme/duration';
import { runClock, type TourStep } from './tour';

const DWELL = '--duration-dwell';

export class Paging {
	index = $state(0);
	/** How far through the dwell on the stop shown it is, from 0 to 1. */
	fraction = $state(0);
	#taken = $state(false);
	#count: number;
	#tour: () => TourStep | undefined;

	/** It opens at `start` off the tour, and at the first stop on it. */
	constructor(count: number, start: number, tour: () => TourStep | undefined) {
		this.#count = count;
		this.#tour = tour;
		this.index = tour()?.on ? 0 : start;
		$effect(() => {
			if (!this.pages || !this.#tour()?.running) return;
			const dwellMs = durationMs(DWELL);
			return runClock((deltaMs) => this.#step(deltaMs / dwellMs));
		});
	}

	/** Whether it pages: its bar is drawn under the stop shown. */
	get pages(): boolean {
		return !this.#taken && (this.#tour()?.on ?? false);
	}

	/** A visitor chose a stop: it holds there, and the tour ends. */
	choose(index: number) {
		this.index = index;
		this.#taken = true;
		this.#tour()?.stop();
	}

	#step(dwells: number) {
		const fraction = Math.min(this.fraction + dwells, 1);
		const last = this.index === this.#count - 1;
		this.#tour()?.report((this.index + fraction) / this.#count);
		if (fraction < 1 || last) {
			this.fraction = fraction;
			return;
		}
		this.index += 1;
		this.fraction = 0;
	}
}
