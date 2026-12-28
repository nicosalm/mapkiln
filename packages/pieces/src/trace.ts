// Traces a solid onto the pieces' pixels, for the bake: where it stands, which way each pixel of it
// faces a light of its own, and where its parts overlap. A figure is lit from the upper left in
// three flat tones under a line, whatever map it stands on.
import { CAMERA, DEPTH, PICTURE } from './camera.ts';
import { type Hit, PART, type Solid } from './solids.ts';
import { TONE } from './tones.ts';

/** Each pixel is tried at this many points a side. */
const SAMPLES = 8;
const MOST_STEPS = 120;
const TOUCHING = 0.0015;
/** Steps fall short of the distance given: a few solids say a little more than it is. */
const CAUTION = 0.8;
const SLOPE_STEP = 0.004;
/** How far out from the surface the sky is looked for, and how much each look counts. */
const SKY_LOOKS = [
	[0.05, 0.35],
	[0.13, 0.35],
	[0.3, 0.3],
] as const;
/** Points of one pixel this near each other in depth lie on one surface. */
const ONE_SURFACE = 0.08;
/** A pixel is the piece's when this share of it is. */
const COVERED = 0.45;
/** The way toward the light: east, up and south, toward whoever looks. */
const LIGHT = unit(-0.55, 0.62, 0.56);
/** A pixel is in the light from this much of it, and half way from this much. */
const STEPS = { light: 0.62, mid: 0.3 } as const;
/** In a crease a pixel has this share of its light. */
const CREASE_LIGHT = 0.6;
/** One part stands before another where two pixels lie this far apart in depth. */
const FOLD_DEPTH = 0.26;
/** A pixel with fewer neighbors of its piece than this is a stray, and is left out. */
const LEAST_NEIGHBORS = 2;
const NEIGHBORS = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
] as const;

function unit(x: number, y: number, z: number): readonly [number, number, number] {
	const length = Math.hypot(x, y, z) || 1;
	return [x / length, y / length, z / length];
}

/** What is seen of a solid through one pixel: none where it covers too little of it. */
interface Seen {
	lit: number;
	near: number;
	hollow: boolean;
}

function seenAt(solid: Solid, column: number, row: number): Seen | undefined {
	const { sin, cos, footY } = CAMERA.carved;
	const { gridPx, span, footX } = PICTURE;
	const at = (x: number, y: number, z: number) => solid(x, y, z).distance;
	const met: {
		normal: readonly [number, number, number];
		open: number;
		near: number;
		part: number;
	}[] = [];
	for (let k = 0; k < SAMPLES * SAMPLES; k++) {
		const px = (column + ((k % SAMPLES) + 0.5) / SAMPLES) / gridPx - footX;
		const py = footY - (row + (Math.floor(k / SAMPLES) + 0.5) / SAMPLES) / gridPx;
		const x = px * span;
		// The picture's own up leans back from the camera, which looks down on the piece.
		const lift = { y: py * span * cos, z: -py * span * sin };
		let near = DEPTH;
		let hit: Hit | undefined;
		for (let step = 0; step < MOST_STEPS && near > -DEPTH; step++) {
			const y = lift.y + near * sin;
			if (y < 0) break;
			const found = solid(x, y, lift.z + near * cos);
			if (found.distance < TOUCHING) {
				hit = found;
				break;
			}
			near -= found.distance * CAUTION;
		}
		if (!hit) continue;
		const y = lift.y + near * sin;
		const z = lift.z + near * cos;
		const e = SLOPE_STEP;
		const normal = unit(
			at(x + e, y, z) - at(x - e, y, z),
			at(x, y + e, z) - at(x, y - e, z),
			at(x, y, z + e) - at(x, y, z - e),
		);
		let open = 0;
		for (const [away, counts] of SKY_LOOKS) {
			const [ox, oy, oz] = [x + normal[0] * away, y + normal[1] * away, z + normal[2] * away];
			open += counts * Math.min(1, Math.max(0, Math.min(at(ox, oy, oz), oy) / away));
		}
		met.push({ normal, open, near, part: hit.part });
	}
	if (met.length / SAMPLES ** 2 < COVERED) return undefined;
	// Where one surface stands before another, the pixel is the nearer one's alone.
	const nearest = Math.max(...met.map(({ near }) => near));
	const own = met.filter(({ near }) => nearest - near < ONE_SURFACE);
	const sum = { east: 0, up: 0, south: 0, open: 0, near: 0, hollow: 0 };
	for (const { normal, open, near, part } of own) {
		sum.east += normal[0];
		sum.up += normal[1];
		sum.south += normal[2];
		sum.open += open;
		sum.near += near;
		if (part === PART.hollow) sum.hollow += 1;
	}
	const length = Math.hypot(sum.east, sum.up, sum.south) || 1;
	const facing = (sum.east * LIGHT[0] + sum.up * LIGHT[1] + sum.south * LIGHT[2]) / length;
	const open = sum.open / own.length;
	return {
		lit: Math.max(0, facing) * (CREASE_LIGHT + (1 - CREASE_LIGHT) * open),
		near: sum.near / own.length,
		hollow: sum.hollow * 2 > own.length,
	};
}

/** A figure's picture: a tone to each pixel, `PICTURE.gridPx` a side. */
export function traced(solid: Solid): Uint8Array {
	const side = PICTURE.gridPx;
	const seen: (Seen | undefined)[] = [];
	for (let row = 0; row < side; row++) {
		for (let column = 0; column < side; column++) seen.push(seenAt(solid, column, row));
	}
	const at = (column: number, row: number) =>
		column < 0 || row < 0 || column >= side || row >= side ? undefined : seen[row * side + column];
	const neighbors = (column: number, row: number) =>
		NEIGHBORS.map(([dx, dy]) => at(column + dx, row + dy)).filter((each) => each !== undefined);
	const strays: number[] = [];
	for (let pixel = 0; pixel < seen.length; pixel++) {
		const own = seen[pixel] && neighbors(pixel % side, Math.floor(pixel / side));
		if (own && own.length < LEAST_NEIGHBORS) strays.push(pixel);
	}
	for (const pixel of strays) seen[pixel] = undefined;
	const tones = new Uint8Array(side * side);
	for (let pixel = 0; pixel < seen.length; pixel++) {
		const own = seen[pixel];
		const beside = neighbors(pixel % side, Math.floor(pixel / side));
		if (!own) tones[pixel] = beside.length > 0 ? TONE.line : TONE.clear;
		else if (own.hollow) tones[pixel] = TONE.line;
		else if (beside.some(({ near }) => near - own.near > FOLD_DEPTH)) tones[pixel] = TONE.fold;
		else if (own.lit >= STEPS.light) tones[pixel] = TONE.light;
		else tones[pixel] = own.lit >= STEPS.mid ? TONE.mid : TONE.shade;
	}
	return tones;
}
