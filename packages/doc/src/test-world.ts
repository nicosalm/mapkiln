import type { Ring } from '@map/scene';
import type { WorldInit } from './world';

export const QUANTUM_M = 10;
export const STYLE = 'builtin:ink';

export const WORLD_INIT: WorldInit = {
	engineVersion: 1,
	seed: 7,
	surface: { kind: 'flat', width: 800_000, height: 400_000, quantum: QUANTUM_M },
	surfaceDefault: 'water',
	units: 'km',
	packs: ['builtin:fantasy'],
	defaultStyle: STYLE,
};

const HALF_SIDE_M = 50_000;

export function square(cx: number, cy: number, half = HALF_SIDE_M): Ring {
	return Float64Array.from([
		cx - half,
		cy - half,
		cx + half,
		cy - half,
		cx + half,
		cy + half,
		cx - half,
		cy + half,
	]);
}
