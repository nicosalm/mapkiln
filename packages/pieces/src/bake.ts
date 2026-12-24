// Bakes the pieces' pictures from their solids into `art/pieces.bin`: `pnpm --filter @map/pieces bake`.
// Run it again whenever a solid or the camera changes. It takes under a minute, a process to a piece.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { strToU8, zlibSync } from 'fflate';
import { CAMERA, DEPTH, PICTURE, SILHOUETTE } from './camera.ts';
import { FIGURES, type Hit, SHAPES, token } from './solids.ts';

const LOOKS = ['carved', 'token'] as const;
/** Each pixel is tried at this many points a side. */
const SAMPLES = 3;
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
const MOST_BYTE = 255;
const MIDDLE_BYTE = 128;
const REACH_BYTE = 127;

function bake(look: (typeof LOOKS)[number], shape: string): Uint8Array {
	const solid = look === 'token' ? token(shape) : (FIGURES[shape] as (typeof FIGURES)[string]);
	const { sin, cos, footY } = CAMERA[look];
	const { sidePx, span, footX } = PICTURE;
	const planes = Array.from({ length: 6 }, () => new Uint8Array(sidePx * sidePx));
	const at = (x: number, y: number, z: number) => solid(x, y, z).distance;
	for (let row = 0; row < sidePx; row++) {
		for (let column = 0; column < sidePx; column++) {
			/** Each point tried that met the piece: which way it faces, how open it lies, how near, and its part. */
			const met: { normal: [number, number, number]; open: number; near: number; part: number }[] =
				[];
			for (let k = 0; k < SAMPLES * SAMPLES; k++) {
				const px = (column + ((k % SAMPLES) + 0.5) / SAMPLES) / sidePx - footX;
				const py = footY - (row + (Math.floor(k / SAMPLES) + 0.5) / SAMPLES) / sidePx;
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
				const nx = at(x + e, y, z) - at(x - e, y, z);
				const ny = at(x, y + e, z) - at(x, y - e, z);
				const nz = at(x, y, z + e) - at(x, y, z - e);
				const length = Math.hypot(nx, ny, nz) || 1;
				const [ux, uy, uz] = [nx / length, ny / length, nz / length];
				let open = 0;
				for (const [away, counts] of SKY_LOOKS) {
					const clear = Math.min(at(x + ux * away, y + uy * away, z + uz * away), y + uy * away);
					open += counts * Math.min(1, Math.max(0, clear / away));
				}
				met.push({ normal: [ux, uy, uz], open, near, part: hit.part });
			}
			const hits = met.length;
			const sum = { east: 0, up: 0, south: 0, open: 0, near: 0 };
			const parts = [0, 0, 0];
			// Where one surface stands before another, the pixel is the nearer one's alone: a mean of
			// the two faces a way neither does, and catches the light where nothing should.
			const nearest = Math.max(...met.map(({ near }) => near));
			const own = met.filter(({ near }) => nearest - near < ONE_SURFACE);
			for (const { normal, open, near, part } of own) {
				sum.east += normal[0];
				sum.up += normal[1];
				sum.south += normal[2];
				sum.open += open;
				sum.near += near;
				parts[part] = (parts[part] ?? 0) + 1;
			}
			if (hits === 0) continue;
			const pixel = row * sidePx + column;
			const length = Math.hypot(sum.east, sum.up, sum.south) || 1;
			const byte = [
				(hits / SAMPLES ** 2) * MOST_BYTE,
				MIDDLE_BYTE + (sum.east / length) * REACH_BYTE,
				MIDDLE_BYTE + (sum.up / length) * REACH_BYTE,
				(sum.open / own.length) * MOST_BYTE,
				((sum.near / own.length + DEPTH) / (2 * DEPTH)) * MOST_BYTE,
				parts.indexOf(Math.max(...parts)),
			];
			byte.forEach((value, plane) => {
				(planes[plane] as Uint8Array)[pixel] = Math.round(value);
			});
		}
	}
	const side = SILHOUETTE.sidePx;
	const silhouette = new Uint8Array(side * side);
	for (let row = 0; row < side; row++) {
		for (let column = 0; column < side; column++) {
			const x = ((column + 0.5) / side - 0.5) * 2 * SILHOUETTE.halfWidth;
			const y = (1 - (row + 0.5) / side) * SILHOUETTE.height;
			let least = Number.POSITIVE_INFINITY;
			for (let z = -1; z <= 1; z += 0.04) least = Math.min(least, at(x, y, z));
			silhouette[row * side + column] = least < 0.012 ? MOST_BYTE : 0;
		}
	}
	const rowsOf = (plane: Uint8Array, width: number) =>
		plane.map((value, i) => (i % width === 0 ? value : value - (plane[i - 1] ?? 0)));
	return Buffer.concat([...planes.map((plane) => rowsOf(plane, sidePx)), rowsOf(silhouette, side)]);
}

const self = fileURLToPath(import.meta.url);
const [, , look, shape, into] = process.argv;
if (into) writeFileSync(into, bake(look as (typeof LOOKS)[number], shape as string));
else {
	const wanted = LOOKS.flatMap((each) => SHAPES.map((figure) => [each, figure] as const));
	const pictures = await Promise.all(
		wanted.map(async ([each, figure]) => {
			const file = join(tmpdir(), `mapkiln-piece-${each}-${figure}.bin`);
			await promisify(execFile)(process.execPath, [self, each, figure, file]);
			return readFileSync(file);
		}),
	);
	const keys = strToU8(JSON.stringify(wanted.map(([each, figure]) => `${each}/${figure}`)));
	const head = Buffer.alloc(4);
	head.writeUInt32BE(keys.length);
	const packed = zlibSync(Buffer.concat([head, keys, ...pictures]), { level: 9 });
	writeFileSync(new URL('../art/pieces.bin', import.meta.url), packed);
	console.log(`${wanted.length} pictures, ${Math.round(packed.length / 1024)} KB`);
}
