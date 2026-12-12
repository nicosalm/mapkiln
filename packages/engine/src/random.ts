import { hash2, toUnit } from '@map/shared';

/** Numbers drawn in turn from a seed by hashing alone, so they are the same in every engine. */
export class SeededRandom {
	private counter = 0;
	constructor(private readonly seed: number) {}

	next(): number {
		this.counter += 1;
		return toUnit(hash2(this.counter, 0, this.seed));
	}

	between(min: number, max: number): number {
		return min + (max - min) * this.next();
	}
}
