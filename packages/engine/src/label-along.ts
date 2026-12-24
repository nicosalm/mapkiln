// A name laid along a path on the page (PLAN D81, D83): each glyph centered on its share of the
// path's length and turned the way the path runs under it, read left to right, on the path or
// beside it. Shared by the names set along lines and those set across areas.
import type { LineSide } from '@map/packs';
import { type Bounds, GLYPH_STRIDE } from '@map/scene';
import type { Face } from '@map/text';
import { boxRound, grown, lengthInside, type Segment, type Setting } from './label-room';

/** The most of some values from one index to another, both in. */
export function maxOf(values: ArrayLike<number>, from: number, to: number): number {
	let most = 0;
	for (let k = Math.max(0, from); k <= to && k < values.length; k++) {
		most = Math.max(most, values[k] ?? 0);
	}
	return most;
}

/** A line walked in even steps on the page and eased, with what was read at each step. */
export interface Walked {
	xs: Float64Array;
	ys: Float64Array;
	heights: Float64Array;
	halves: Float64Array;
}

/** The strip under a glyph as laid: its origin, the way it runs, and the strip along and down from there. */
export interface Turned {
	ox: number;
	oy: number;
	ux: number;
	uy: number;
	box: Bounds;
}

/**
 * A name laid along a stretch: each glyph's origin and direction, what of the page the strip
 * under each glyph covers, and that strip turned the way the glyph runs.
 */
export interface Laid {
	glyphs: Float64Array;
	boxes: Bounds[];
	turned: Turned[];
	/** The point of the page it is drawn about, with the ground there. */
	x: number;
	y: number;
	heightM: number;
}

/** How far a name's baseline runs from its line's middle, toward the top of the page as it reads. */
export function baselineOff(
	side: LineSide,
	setting: Setting,
	scale: number,
	halfM: number,
	gapM: number,
	clearM: number,
): number {
	if (side === 'on') return (-(setting.ink.minY + setting.ink.maxY) / 2) * scale;
	const off = halfM + gapM + clearM;
	return side === 'above' ? off - setting.ink.minY * scale : -(off + setting.ink.maxY * scale);
}

/**
 * A name laid along a stretch of a walked line on a side of it: centered on the stretch, each
 * glyph turned to the way the line runs under it, read left to right.
 */
export function laidAlong(
	walk: Walked,
	{ from, to, side }: { from: number; to: number; side: LineSide },
	setting: Setting,
	face: Face,
	scale: number,
	gapM: number,
	clearM: number,
	liftPerM: number,
	leastBendM: number,
	fits: (box: Bounds, glyph: Turned) => boolean,
): Laid | undefined {
	const { xs, ys, heights, halves } = walk;
	const forward = (xs[to] ?? 0) >= (xs[from] ?? 0);
	const count = to - from + 1;
	const index = (k: number) => (forward ? from + k : to - k);
	const off = baselineOff(side, setting, scale, maxOf(halves, from, to), gapM, clearM);
	// The baseline: the eased line moved off it, square to the way it reads.
	const bx = new Float64Array(count);
	const by = new Float64Array(count);
	const length = new Float64Array(count);
	for (let k = 0; k < count; k++) {
		const before = index(Math.max(0, k - 1));
		const after = index(Math.min(count - 1, k + 1));
		const tx = (xs[after] ?? 0) - (xs[before] ?? 0);
		const ty = (ys[after] ?? 0) - (ys[before] ?? 0);
		const tl = Math.sqrt(tx * tx + ty * ty);
		if (tl === 0) return undefined;
		const i = index(k);
		bx[k] = (xs[i] ?? 0) + (ty / tl) * off;
		by[k] = (ys[i] ?? 0) - (tx / tl) * off;
		if (k > 0) {
			const dx = (bx[k] ?? 0) - (bx[k - 1] ?? 0);
			const dy = (by[k] ?? 0) - (by[k - 1] ?? 0);
			length[k] = (length[k - 1] ?? 0) + Math.sqrt(dx * dx + dy * dy);
		}
	}
	const total = length[count - 1] ?? 0;
	const textM = setting.advance * scale;
	if (textM > total) return undefined;
	const start = (total - textM) / 2;
	const middle = index(Math.floor(count / 2));
	const ax = xs[middle] ?? 0;
	const ay = ys[middle] ?? 0;
	const glyphs = new Float64Array(setting.glyphs.length * GLYPH_STRIDE);
	const boxes: Bounds[] = [];
	const turned: Turned[] = [];
	let segment = 0;
	for (let g = 0; g < setting.glyphs.length; g++) {
		const glyph = setting.glyphs[g] ?? 0;
		const advanceM = face.advance(glyph) * scale;
		const center = start + (setting.offsets[g] ?? 0) * scale + advanceM / 2;
		while (segment < count - 2 && (length[segment + 1] ?? 0) < center) segment++;
		const span = (length[segment + 1] ?? 0) - (length[segment] ?? 0);
		const t = span > 0 ? (center - (length[segment] ?? 0)) / span : 0;
		const dx = (bx[segment + 1] ?? 0) - (bx[segment] ?? 0);
		const dy = (by[segment + 1] ?? 0) - (by[segment] ?? 0);
		const dl = Math.sqrt(dx * dx + dy * dy);
		const ux = dl > 0 ? dx / dl : 1;
		const uy = dl > 0 ? dy / dl : 0;
		const ox = (bx[segment] ?? 0) + dx * t - (ux * advanceM) / 2;
		const oy = (by[segment] ?? 0) + dy * t - (uy * advanceM) / 2;
		const at = g * GLYPH_STRIDE;
		glyphs[at] = glyph;
		glyphs[at + 1] = ox - ax;
		glyphs[at + 2] = oy - ay;
		glyphs[at + 3] = ux;
		glyphs[at + 4] = uy;
		// The strip the glyph's part of the name covers, from its origin to the next glyph's, as
		// high as the name's ink reaches, with the room it keeps round it: nothing stands between letters
		// a name is spaced out in. Along the baseline and down from it, turned the way it runs.
		const ink = face.box(glyph);
		const next = setting.offsets[g + 1];
		const reach = next === undefined ? advanceM : (next - (setting.offsets[g] ?? 0)) * scale;
		const left = Math.min(0, ink.minX * scale) - clearM;
		const right = Math.max(reach, ink.maxX * scale) + clearM;
		const top = -setting.ink.maxY * scale - clearM;
		const bottom = -setting.ink.minY * scale + clearM;
		const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
		for (const [along, down] of [
			[left, top],
			[right, top],
			[right, bottom],
			[left, bottom],
		] as const) {
			const x = ox + along * ux - down * uy;
			const y = oy + along * uy + down * ux;
			box.minX = Math.min(box.minX, x);
			box.minY = Math.min(box.minY, y);
			box.maxX = Math.max(box.maxX, x);
			box.maxY = Math.max(box.maxY, y);
		}
		const strip = { ox, oy, ux, uy, box: { minX: left, minY: top, maxX: right, maxY: bottom } };
		// A stretch is given up at the first glyph that bends too sharply or meets anything.
		if (g > 0 && !bendsGently(glyphs.subarray(at - GLYPH_STRIDE, at + GLYPH_STRIDE), leastBendM)) {
			return undefined;
		}
		if (!fits(box, strip)) return undefined;
		boxes.push(box);
		turned.push(strip);
	}
	const heightM = heights[middle] ?? 0;
	return { glyphs, boxes, turned, x: ax, y: ay + heightM * liftPerM, heightM };
}

/** What a laid name covers of the page about the point it is drawn about, its halo included. */
export function laidBounds(
	{ boxes, x, y, heightM }: Laid,
	{ clearM, haloM }: { clearM: number; haloM: number },
	liftPerM: number,
): Bounds {
	const anchorY = y - heightM * liftPerM;
	const { minX, minY, maxX, maxY } = boxRound(boxes);
	// The boxes hold the room the name keeps, which a large name's halo may reach past.
	return grown(
		{ minX: minX - x, minY: minY - anchorY, maxX: maxX - x, maxY: maxY - anchorY },
		Math.max(0, haloM - clearM),
	);
}

/** How much of a segment lies within `apart` of a glyph's box, read in the glyph's own frame. */
export function lengthNear([ax, ay, bx, by]: Segment, glyph: Turned, apart: number): number {
	const { ox, oy, ux, uy, box } = glyph;
	// The segment along the glyph's baseline and down from it.
	const aAlong = (ax - ox) * ux + (ay - oy) * uy;
	const aDown = (ay - oy) * ux - (ax - ox) * uy;
	const bAlong = (bx - ox) * ux + (by - oy) * uy;
	const bDown = (by - oy) * ux - (bx - ox) * uy;
	const near = {
		minX: box.minX - apart,
		minY: box.minY - apart,
		maxX: box.maxX + apart,
		maxY: box.maxY + apart,
	};
	return lengthInside(aAlong, aDown, bAlong, bDown, near);
}

/** Whether a segment comes within `apart` of a glyph's box, read in the glyph's own frame. */
export function segmentMeets(segment: Segment, glyph: Turned, apart: number): boolean {
	return lengthNear(segment, glyph, apart) > 0;
}

/**
 * Whether a name bends round no tighter a radius than `leastM`: each two glyphs side by side
 * turn from each other by at most the angle that radius turns over the distance between them.
 * For an angle that small its cosine is one less half its square, so no trigonometry is read.
 */
export function bendsGently(glyphs: Float64Array, leastM: number): boolean {
	for (let at = GLYPH_STRIDE; at < glyphs.length; at += GLYPH_STRIDE) {
		const before = at - GLYPH_STRIDE;
		const dx = (glyphs[at + 1] ?? 0) - (glyphs[before + 1] ?? 0);
		const dy = (glyphs[at + 2] ?? 0) - (glyphs[before + 2] ?? 0);
		const turn =
			(glyphs[at + 3] ?? 1) * (glyphs[before + 3] ?? 1) +
			(glyphs[at + 4] ?? 0) * (glyphs[before + 4] ?? 0);
		if (turn < 1 - (dx * dx + dy * dy) / (2 * leastM * leastM)) return false;
	}
	return true;
}
