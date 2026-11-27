import type { Ring } from '@map/scene';
import type { Paths64 } from 'clipper2-ts';
import type { WorldFrame } from './geometry';
import type { SurfaceOp, SurfaceValue } from './surface';

export const FRAME: WorldFrame = { quantumM: 10, seed: 7 };
/** 1 : 10,000,000 — a continental sheet. */
export const METERS_PER_MM = 10_000;
const CIRCLE_SEGMENTS = 96;
const DEFAULT_CORRIDOR_M = 20_000;

export function circle(cx: number, cy: number, radius: number, segments = CIRCLE_SEGMENTS): Ring {
	const ring = new Float64Array(segments * 2);
	for (let i = 0; i < segments; i++) {
		const angle = (i / segments) * Math.PI * 2;
		ring[i * 2] = cx + Math.cos(angle) * radius;
		ring[i * 2 + 1] = cy + Math.sin(angle) * radius;
	}
	return ring;
}

let nextId = 0;

export function op(
	outline: Ring,
	value: SurfaceValue = 'land',
	overrides: Partial<SurfaceOp> = {},
): SurfaceOp {
	nextId += 1;
	return {
		id: `op_${nextId}`,
		value,
		shape: [outline],
		corridorM: DEFAULT_CORRIDOR_M,
		roughness: 1,
		...overrides,
	};
}

/**
 * Paths with no negative zeros. The clipper may give a coordinate as -0 or as 0 by the way
 * it came to it; the two are the same number to every later computation, and a stored fold
 * keeps neither apart, so results are compared without the sign.
 */
export function unsigned(paths: Paths64): Paths64 {
	return paths.map((path) => path.map((p) => ({ x: p.x + 0, y: p.y + 0, z: (p.z ?? 0) + 0 })));
}
