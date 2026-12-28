// Bakes the pieces' pictures into `art/pieces.bin`: `pnpm --filter @map/pieces bake`. A figure is
// traced from its solid, a process to a figure, and a token is drawn. Run it again whenever a solid,
// the camera, a rule of the drawing or a flag's symbol changes. It takes under a minute.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { strToU8, zlibSync } from 'fflate';
import { counter } from './counter.ts';
import { emblemOf } from './emblems.ts';
import { FIGURES, SHAPES } from './solids.ts';
import { traced } from './trace.ts';

const LOOKS = ['carved', 'token'] as const;
type Look = (typeof LOOKS)[number];
const HEAD_BYTES = 4;

function picture(look: Look, shape: string): Uint8Array {
	if (look === 'token') return counter(emblemOf(shape));
	const solid = FIGURES[shape];
	if (!solid) throw new Error(`No figure of a ${shape}`);
	return traced(solid);
}

const self = fileURLToPath(import.meta.url);
const [, , look, shape, into] = process.argv;
if (into) writeFileSync(into, picture(look as Look, shape as string));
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
	const head = Buffer.alloc(HEAD_BYTES);
	head.writeUInt32BE(keys.length);
	const packed = zlibSync(Buffer.concat([head, keys, ...pictures]), { level: 9 });
	writeFileSync(new URL('../art/pieces.bin', import.meta.url), packed);
	console.log(`${wanted.length} pictures, ${packed.length} bytes`);
}
