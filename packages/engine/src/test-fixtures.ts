import type { Ring } from '@map/scene';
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
