// Checks what ground a route's stroke crosses. A class that runs over water is only drawn over
// water, so a stroke that crosses none would create a route that nobody can see.
import type { HeightSource } from '@map/scene';

/**
 * Returns whether a stroke crosses a sea or a lake. The stroke is a list of x, y pairs on the
 * ground, and it is sampled once per cell. The ground only records the distance inland for a
 * few cells, so this checks which side of the shore each sample is on.
 */
export function strokeCrossesWater(
	path: Float64Array,
	ground: Pick<HeightSource, 'inlandAt' | 'cellM'>,
): boolean {
	const afloat = (x: number, y: number) => ground.inlandAt(x, y) < 0;
	for (let k = 0; k + 1 < path.length; k += 2) {
		const ax = path[k] ?? 0;
		const ay = path[k + 1] ?? 0;
		if (afloat(ax, ay)) return true;
		if (k + 3 >= path.length) break;
		const alongX = (path[k + 2] ?? 0) - ax;
		const alongY = (path[k + 3] ?? 0) - ay;
		const steps = Math.ceil(Math.hypot(alongX, alongY) / ground.cellM);
		for (let step = 1; step < steps; step++) {
			if (afloat(ax + (alongX * step) / steps, ay + (alongY * step) / steps)) return true;
		}
	}
	return false;
}
