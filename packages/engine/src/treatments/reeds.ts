// Marsh as the classic atlas symbol: a level stroke with a tuft of reeds, sometimes a second
// shorter stroke below.
import type { ReedsTreatment } from '@map/packs';
import type { Ring } from '@map/scene';
import { type MarksRenderer, type Point, place, variations } from './types';

const SIZE_JITTER = 0.4;
/** Reeds in the narrowest strokes shrink to this share of full size. */
const MIN_SCALE = 0.5;
/** The tallest reed stands about half the stroke's length. */
const HEIGHT_OF_LENGTH = 0.5;
const SAG_OF_LENGTH = 0.03;
/** Tuft strokes: [offset along the base, height], as fractions of the length. */
const TUFT: readonly (readonly [number, number])[] = [
	[-0.11, 0.3],
	[0, 0.44],
	[0.11, 0.3],
];
/** Outer reeds lean outward by this fraction of their offset per unit of height. */
const SPLAY = 1.6;
const TUFT_SHIFT_OF_LENGTH = 0.2;
const SECOND_STROKE_CHANCE = 0.5;
const SECOND_STROKE: readonly [Point, Point] = [
	[-0.42, 0.24],
	[0.08, 0.24],
];
const VARIATION_COUNT = 4;

export const reeds: MarksRenderer<ReedsTreatment> = {
	minScale: MIN_SCALE,
	footprintMm: (params) => ({
		halfWidth: params.lengthMm / 2,
		height: params.lengthMm * HEIGHT_OF_LENGTH,
	}),
	finestSpacingMm: (params) => params.spacingMm * MIN_SCALE,
	reachMm: (params) => params.edgeMarginMm,
	spacingMm: (params, at) => params.spacingMm * at.scale,
	lineWidthMm: (params) => params.lineWidthMm,
	mark(site, params, metersPerMm) {
		const [size = 0, shift = 0, tall = 0, second = 0] = variations(site.hash, VARIATION_COUNT);
		const length = params.lengthMm * site.scale * (1 - SIZE_JITTER / 2 + SIZE_JITTER * size);
		const tuftX = length * TUFT_SHIFT_OF_LENGTH * (shift - 0.5);
		const lines: Ring[] = [
			place(
				[
					[-length / 2, 0],
					[0, length * SAG_OF_LENGTH],
					[length / 2, 0],
				],
				site,
				metersPerMm,
			),
			...TUFT.map(([offset, height]) => {
				const x = tuftX + offset * length;
				const top = height * length * (1 - SIZE_JITTER / 2 + SIZE_JITTER * tall);
				return place(
					[
						[x, 0],
						[x + offset * length * SPLAY * (top / length), -top],
					],
					site,
					metersPerMm,
				);
			}),
		];
		if (second < SECOND_STROKE_CHANCE) {
			lines.push(
				place(
					SECOND_STROKE.map(([x, y]) => [x * length, y * length] as const),
					site,
					metersPerMm,
				),
			);
		}
		return { lines };
	},
};
