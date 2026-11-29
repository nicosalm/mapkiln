// What tests of names read of a label: the page its glyphs cover.
import { type Bounds, GLYPH_STRIDE, type LabelItem } from '@map/scene';
import type { FaceId, FaceSet } from '@map/text';

/** The page's box round each inked glyph of a label, its halo included, turned the way it runs. */
export function inkBoxes(label: LabelItem, faces: FaceSet, liftPerM: number): Bounds[] {
	const face = faces.get(label.face as FaceId);
	if (!face) return [];
	const scale = label.emM / face.unitsPerEm;
	const halo = label.halo?.widthM ?? 0;
	const anchorY = label.y - label.heightM * liftPerM;
	const boxes: Bounds[] = [];
	for (let at = 0; at < label.glyphs.length; at += GLYPH_STRIDE) {
		const ink = face.box(label.glyphs[at] ?? 0);
		if (ink.maxX <= ink.minX) continue;
		const ox = label.x + (label.glyphs[at + 1] ?? 0);
		const oy = anchorY + (label.glyphs[at + 2] ?? 0);
		const ux = label.glyphs[at + 3] ?? 1;
		const uy = label.glyphs[at + 4] ?? 0;
		const corners = [
			[ink.minX * scale - halo, -ink.maxY * scale - halo],
			[ink.maxX * scale + halo, -ink.maxY * scale - halo],
			[ink.maxX * scale + halo, -ink.minY * scale + halo],
			[ink.minX * scale - halo, -ink.minY * scale + halo],
		].map(([along = 0, down = 0]) => [ox + along * ux - down * uy, oy + along * uy + down * ux]);
		const xs = corners.map(([x = 0]) => x);
		const ys = corners.map(([, y = 0]) => y);
		boxes.push({
			minX: Math.min(...xs),
			minY: Math.min(...ys),
			maxX: Math.max(...xs),
			maxY: Math.max(...ys),
		});
	}
	return boxes;
}

/** Whether two boxes share any of the page. */
export function boxesMeet(a: Bounds, b: Bounds): boolean {
	return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
}

/** How far apart two boxes lie on the page: nothing where they meet. */
export function boxGap(a: Bounds, b: Bounds): number {
	const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
	const dy = Math.max(0, a.minY - b.maxY, b.minY - a.maxY);
	return Math.hypot(dx, dy);
}
