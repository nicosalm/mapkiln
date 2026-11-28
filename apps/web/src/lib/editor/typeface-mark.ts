// A few letters drawn from a face's own outlines, for showing what a typeface looks like
// without loading it into the page's fonts: SVG path data, and the box the ink fills.
import { type Face, shape } from '@map/text';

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
		const at = (x: number, y: number) => `${x0 + x} ${-y}`;
		for (const step of face.steps(glyph)) {
			if (step.type === 'M' || step.type === 'L') d += `${step.type}${at(step.x, step.y)}`;
			else if (step.type === 'Q') d += `Q${at(step.x1, step.y1)} ${at(step.x, step.y)}`;
			else if (step.type === 'C')
				d += `C${at(step.x1, step.y1)} ${at(step.x2, step.y2)} ${at(step.x, step.y)}`;
			else d += 'Z';
		}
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
