import type { Ring } from '@map/scene';
import { Fingerprint } from '@map/shared';
import type { Path64, Paths64 } from 'clipper2-ts';

export interface WorldFrame {
	/** Meters per stored coordinate unit (DATA_MODEL §2.1). */
	quantumM: number;
	seed: number;
}

/**
 * Euclidean length. `Math.hypot` may round differently between JavaScript engines, while
 * `Math.sqrt` is correctly rounded everywhere, so derived output stays identical across browsers.
 */
export function distance(dx: number, dy: number): number {
	return Math.sqrt(dx * dx + dy * dy);
}

/** How far a point lies from the nearest point of the stretch from a to b, squared. */
export function squaredFromStretch(
	x: number,
	y: number,
	ax: number,
	ay: number,
	bx: number,
	by: number,
): number {
	const alongX = bx - ax;
	const alongY = by - ay;
	const lengthSquared = alongX * alongX + alongY * alongY;
	const t =
		lengthSquared > 0
			? Math.min(1, Math.max(0, ((x - ax) * alongX + (y - ay) * alongY) / lengthSquared))
			: 0;
	const dx = x - (ax + alongX * t);
	const dy = y - (ay + alongY * t);
	return dx * dx + dy * dy;
}

export function signedArea(ring: Ring): number {
	let twiceArea = 0;
	const n = ring.length / 2;
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		twiceArea +=
			(ring[i * 2] ?? 0) * (ring[j * 2 + 1] ?? 0) - (ring[j * 2] ?? 0) * (ring[i * 2 + 1] ?? 0);
	}
	return twiceArea / 2;
}

export function totalArea(rings: readonly Ring[]): number {
	return rings.reduce((sum, ring) => sum + signedArea(ring), 0);
}

export function ringToPath(ring: Ring, quantumM: number, z: number): Path64 {
	const path: Path64 = [];
	for (let i = 0; i < ring.length; i += 2) {
		path.push({
			x: Math.round((ring[i] ?? 0) / quantumM),
			y: Math.round((ring[i + 1] ?? 0) / quantumM),
			z,
		});
	}
	return path;
}

export function pathToRing(path: Path64, quantumM: number): Ring {
	const ring = new Float64Array(path.length * 2);
	path.forEach((point, i) => {
		ring[i * 2] = point.x * quantumM;
		ring[i * 2 + 1] = point.y * quantumM;
	});
	return ring;
}

export function pathsToRings(paths: Paths64, quantumM: number): Ring[] {
	return paths.map((path) => pathToRing(path, quantumM));
}

/** Whether two lists of rings hold the very same points in the same order. */
export function sameRings(a: readonly Path64[], b: readonly Path64[]): boolean {
	if (a.length !== b.length) return false;
	for (let r = 0; r < a.length; r++) {
		const one = a[r];
		const other = b[r];
		if (!one || !other || one.length !== other.length) return false;
		if (one === other) continue;
		for (let k = 0; k < one.length; k++) {
			if (one[k]?.x !== other[k]?.x || one[k]?.y !== other[k]?.y) return false;
		}
	}
	return true;
}

const digests = new WeakMap<Paths64, string>();

/**
 * The digest of an outline's points: equal digests mean the same outline. Worked out once for
 * an outline and kept with it: an outline is never changed where it lies, and most derives
 * ask again about the very ones of the derive before.
 */
export function pathsDigest(paths: Paths64): string {
	let digest = digests.get(paths);
	if (digest === undefined) {
		const print = new Fingerprint();
		addPaths(print, paths);
		digest = print.digest();
		digests.set(paths, digest);
	}
	return digest;
}

/** Adds every point of the paths to a fingerprint: equal digests mean the same outline. */
export function addPaths(fingerprint: Fingerprint, paths: Paths64): void {
	fingerprint.add(paths.length);
	for (const path of paths) {
		fingerprint.add(path.length);
		for (const point of path) fingerprint.add(point.x).add(point.y);
	}
}
