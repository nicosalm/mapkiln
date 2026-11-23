// Tree crowns lit from the upper left. The shadow is the crown minus the same crown shifted
// toward the light: a crescent on the lower right whose outer edge is the crown's own
// scalloped outline. Packed without trunks the crowns form a forest canopy; spaced out on
// trunks they read as open woodland.
import type { TreesTreatment } from '@map/packs';
import { cosSin } from '@map/shared';
import { LIGHT_ACROSS } from '../light';
import { type MarksRenderer, type Point, place, variations } from './types';

const SIZE_JITTER = 0.3;
/** Trees in the narrowest strokes shrink to this share of full size. */
const MIN_SCALE = 0.55;
/** The crown sits this far down over the trunk's top, as a fraction of its radius. */
const CROWN_OVERLAP = 0.15;
const LOBES = 5;
const LOBE_DEPTH = 0.16;
const OUTLINE_STEPS = 40;
const FULL_TURN = Math.PI * 2;
/** How far the cutting crown is shifted toward the light: the crescent's thickest part. */
const SHADOW_DEPTH_OF_RADIUS = 0.5;
const VARIATION_COUNT = 2;

function insidePolygon(polygon: readonly Point[], [x, y]: Point): boolean {
	let inside = false;
	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const [xi = 0, yi = 0] = polygon[i] ?? [];
		const [xj = 0, yj = 0] = polygon[j] ?? [];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

/** The longest circular run of samples where `keep` holds, in order. */
function run(points: readonly Point[], keep: readonly boolean[]): Point[] {
	const n = points.length;
	if (keep.every(Boolean)) return [...points];
	let bestStart = -1;
	let bestLength = 0;
	for (let start = 0; start < n; start++) {
		if (!keep[start] || keep[(start + n - 1) % n]) continue;
		let length = 0;
		while (length < n && keep[(start + length) % n]) length++;
		if (length > bestLength) {
			bestStart = start;
			bestLength = length;
		}
	}
	return Array.from({ length: bestLength }, (_, k) => points[(bestStart + k) % n] ?? [0, 0]);
}

export interface TreeShape {
	crown: Point[];
	/** The crown's lower right: its own rim outside the cutter, back along the cutter's rim. */
	shadow: Point[];
	trunk?: Point[];
}

/** Crown outlines come in this many lobe phases; each is computed once, at unit radius. */
const PHASE_VARIANTS = 32;
const UNIT_DIRECTIONS = Array.from({ length: OUTLINE_STEPS }, (_, k) =>
	cosSin((FULL_TURN * k) / OUTLINE_STEPS),
);

interface UnitCrown {
	crown: Point[];
	shadow: Point[];
}

function unitCrown(variant: number): UnitCrown {
	const phase = variant / PHASE_VARIANTS;
	const rimAround = (origin: Point): Point[] =>
		UNIT_DIRECTIONS.map(([cos, sin], k) => {
			const [lobeCos] = cosSin(((FULL_TURN * k) / OUTLINE_STEPS) * (LOBES / 2) + phase * FULL_TURN);
			const r = 1 + LOBE_DEPTH * (Math.abs(lobeCos) - 1);
			return [origin[0] + cos * r, origin[1] + sin * r];
		});
	const crown = rimAround([0, 0]);
	const cutter = rimAround([
		LIGHT_ACROSS.x * SHADOW_DEPTH_OF_RADIUS,
		LIGHT_ACROSS.y * SHADOW_DEPTH_OF_RADIUS,
	]);
	const outer = run(
		crown,
		crown.map((point) => !insidePolygon(cutter, point)),
	);
	const inner = run(
		cutter,
		cutter.map((point) => insidePolygon(crown, point)),
	);
	return { crown, shadow: [...outer, ...inner.reverse()] };
}

const UNIT_CROWNS = Array.from({ length: PHASE_VARIANTS }, (_, variant) => unitCrown(variant));

export function treeShape(params: TreesTreatment, scale: number, hash: number): TreeShape {
	const [size = 0, phase = 0] = variations(hash, VARIATION_COUNT);
	const crownMm = params.crownMm * scale;
	const radius = (crownMm / 2) * (1 - SIZE_JITTER / 2 + SIZE_JITTER * size);
	const trunk = crownMm * params.trunkOfCrown;
	const center: Point = [0, -trunk - radius * (1 - CROWN_OVERLAP)];
	const unit = UNIT_CROWNS[Math.floor(phase * PHASE_VARIANTS)] ?? UNIT_CROWNS[0];
	const placed = (points: readonly Point[]) =>
		points.map(([x, y]): Point => [center[0] + x * radius, center[1] + y * radius]);
	const crown = placed(unit?.crown ?? []);
	const bottom = Math.max(...crown.map(([, y]) => y));
	return {
		crown: [...crown, crown[0] ?? center],
		shadow: placed(unit?.shadow ?? []),
		...(trunk > 0
			? {
					trunk: [
						[0, 0],
						[0, bottom],
					],
				}
			: {}),
	};
}

export const trees: MarksRenderer<TreesTreatment> = {
	minScale: MIN_SCALE,
	footprintMm: (params) => ({
		halfWidth: params.crownMm / 2,
		height: params.crownMm * (1 + params.trunkOfCrown),
	}),
	finestSpacingMm: (params) => params.spacingMm * MIN_SCALE,
	reachMm: (params) => params.edgeMarginMm,
	spacingMm: (params, at) => params.spacingMm * at.scale,
	lineWidthMm: (params) => params.lineWidthMm,
	mark(site, params, metersPerMm) {
		const { crown, shadow, trunk } = treeShape(params, site.scale, site.hash);
		return {
			body: place(crown, site, metersPerMm),
			shade: shadow.length >= 3 ? [place(shadow, site, metersPerMm)] : [],
			lines: [place(crown, site, metersPerMm), ...(trunk ? [place(trunk, site, metersPerMm)] : [])],
		};
	},
};
