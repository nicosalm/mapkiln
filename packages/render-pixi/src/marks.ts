// Marks: what people put on the map at a point, drawn over the surface. A mark is shapes laid
// one over another; each kind of shape is drawn by what is registered for it here.
import { type ColorRole, type MarkItem, type MarkShape, markReachM } from '@map/scene';
import type { Graphics } from 'pixi.js';
import type { Placed } from './parts';

/** Draws one shape about a point, both in the renderer's own units of `unitM` meters each. */
type Painter<Kind extends MarkShape['kind']> = (
	g: Graphics,
	shape: Extract<MarkShape, { kind: Kind }>,
	x: number,
	y: number,
	unitM: number,
	color: number,
) => void;

const PAINTERS: { [Kind in MarkShape['kind']]: Painter<Kind> } = {
	disc: (g, { radiusM }, x, y, unitM, color) => {
		g.circle(x, y, radiusM / unitM).fill(color);
	},
	ring: (g, { radiusM, widthM }, x, y, unitM, color) => {
		g.circle(x, y, radiusM / unitM).stroke({ color, width: widthM / unitM });
	},
	polygon: (g, { points, opacity = 1 }, x, y, unitM, color) => {
		g.poly(
			points.map((value, index) => (index % 2 === 0 ? x : y) + value / unitM),
			true,
		).fill({ color, alpha: opacity });
	},
};

/** Draws a mark's shapes about a point, the first lowest, each in the color its role has. */
export function paintMark(
	g: Graphics,
	shapes: readonly MarkShape[],
	x: number,
	y: number,
	unitM: number,
	colorOf: (role: ColorRole) => number,
): void {
	for (const shape of shapes) {
		(PAINTERS[shape.kind] as Painter<MarkShape['kind']>)(
			g,
			shape,
			x,
			y,
			unitM,
			colorOf(shape.color),
		);
	}
}

/**
 * Where a mark is drawn: it belongs to the part of the map it stands in, and covers the page
 * as far as its shapes reach from where its ground is drawn.
 */
export function markPlaced(mark: MarkItem, liftPerM: number): Placed {
	const { x, y, heightM } = mark;
	const reachM = markReachM(mark);
	const drawnY = y - heightM * liftPerM;
	return {
		x,
		y,
		bounds: { minX: x - reachM, minY: drawnY - reachM, maxX: x + reachM, maxY: drawnY + reachM },
	};
}
