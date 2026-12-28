// A token's picture, for the bake: a round counter seen from straight above, on a foot as a tile of
// the interface is, bearing an emblem. It is drawn by rules in whole numbers, as a flag is.
import { COUNTER, COUNTER_MIDDLE, PICTURE } from './camera.ts';
import { TONE } from './tones.ts';

/** An emblem's pixels, row by row: `#` its body, `o` the lines in it, anything else clear. */
export type EmblemRows = readonly string[];

/** A ring runs round the face this far in from its edge, this wide. */
const RING = { inPx: 2, widePx: 1 } as const;

/** A token's picture: a tone to each pixel, `PICTURE.gridPx` a side. */
export function counter(emblem: EmblemRows): Uint8Array {
	const side = PICTURE.gridPx;
	const { acrossPx: across, linePx, footPx } = COUNTER;
	const { column: midX, row: midY } = COUNTER_MIDDLE;
	/** Within a round `width` across about the face's middle, moved `down`. Twice the distances, to stay in whole numbers. */
	const within = (x: number, y: number, width: number, down = 0) =>
		(2 * (x - midX)) ** 2 + (2 * (y - midY - down)) ** 2 <= width * width;
	/** Within the face's side: what of the foot shows under it. */
	const inSide = (x: number, y: number, width: number) =>
		within(x, y, width, footPx) ||
		(Math.abs(2 * (x - midX)) <= width && y >= midY && y <= midY + footPx);
	const ringOut = across - 2 * RING.inPx;
	const lined = across + 2 * linePx;
	const tones = new Uint8Array(side * side);
	for (let y = 0; y < side; y++) {
		for (let x = 0; x < side; x++) {
			let tone: number = TONE.clear;
			if (within(x, y, across)) {
				const onRing = within(x, y, ringOut) && !within(x, y, ringOut - 2 * RING.widePx);
				tone = onRing ? TONE.mid : TONE.light;
			} else if (within(x, y, lined)) tone = TONE.line;
			else if (inSide(x, y, across)) tone = TONE.shade;
			else if (inSide(x, y, lined)) tone = TONE.line;
			tones[y * side + x] = tone;
		}
	}
	const left = midX - Math.floor(((emblem[0]?.length ?? 0) - 1) / 2);
	const top = midY - Math.floor((emblem.length - 1) / 2);
	emblem.forEach((pixels, row) => {
		[...pixels].forEach((pixel, column) => {
			const at = (top + row) * side + left + column;
			if (pixel === '#') tones[at] = TONE.emblem;
			else if (pixel === 'o') tones[at] = TONE.light;
		});
	});
	return tones;
}
