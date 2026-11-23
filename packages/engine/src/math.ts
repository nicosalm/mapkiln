export function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}

/** Smooth 0 to 1 ramp (cubic): blends that start and end without a crease. */
export function smoothstep(value: number): number {
	const t = clamp01(value);
	return t * t * (3 - 2 * t);
}
