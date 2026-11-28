// Setting a line of text: one glyph to each character, each pair kerned, letter spacing laid
// between characters and never after the last. Only sums of the font's own numbers, so a text
// comes out the same everywhere.
import type { Face } from './face';

export interface Shaped {
	glyphs: readonly number[];
	/** Where each glyph's origin lies along the baseline from the start of the text, in font units. */
	offsets: readonly number[];
	/** How far the text runs, to the end of its last glyph's advance, in font units. */
	advance: number;
}

/** A text set in a face, spaced out by `trackingEm` of the em between each two characters. */
export function shape(face: Face, text: string, trackingEm = 0): Shaped {
	const glyphs: number[] = [];
	for (const char of text.normalize('NFC')) glyphs.push(face.glyphOf(char.codePointAt(0) ?? 0));
	const tracking = trackingEm * face.unitsPerEm;
	const offsets: number[] = [];
	let pen = 0;
	let previous: number | undefined;
	for (const glyph of glyphs) {
		if (previous !== undefined) pen += face.kerning(previous, glyph) + tracking;
		offsets.push(pen);
		pen += face.advance(glyph);
		previous = glyph;
	}
	return { glyphs, offsets, advance: pen };
}
