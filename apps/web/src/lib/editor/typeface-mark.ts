// A few letters drawn from a face's own outlines, for showing what a typeface looks like
// without loading it into the page's fonts: SVG path data, and the box the ink fills.
import { type Face, pathData, shape } from '@map/text';

export interface FaceMark {
	/** Path data in font units, y down the page as SVG draws. */
	d: string;
	/** What of that the ink covers: an SVG viewBox. */
	viewBox: string;
}

/** Some text set in a face, kerned as the face kerns it, as one path. */
export function faceMark(face: Face, text: string): FaceMark {
	const { glyphs, offsets } = shape(face, text);
	let d = '';
	let minX = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let top = Number.POSITIVE_INFINITY;
	let bottom = Number.NEGATIVE_INFINITY;
	glyphs.forEach((glyph, index) => {
		const x0 = offsets[index] ?? 0;
		d += pathData(face.steps(glyph), (x, y) => `${x0 + x} ${-y}`);
		const box = face.box(glyph);
		if (box.maxX <= box.minX) return;
		minX = Math.min(minX, x0 + box.minX);
		maxX = Math.max(maxX, x0 + box.maxX);
		top = Math.min(top, -box.maxY);
		bottom = Math.max(bottom, -box.minY);
	});
	if (minX > maxX) return { d, viewBox: '0 0 0 0' };
	return { d, viewBox: `${minX} ${top} ${maxX - minX} ${bottom - top}` };
}
