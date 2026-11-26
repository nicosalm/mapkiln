import { deriveMap, type SurfaceOp } from '@map/engine';
import { fantasyPack, inkStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { pixelsForMm, sceneToSvg } from './index';

const METERS_PER_MM = 10_000;
const HALF_M = 1_000_000;
const EXTENT = { minX: -HALF_M * 2, minY: -HALF_M, maxX: HALF_M * 2, maxY: HALF_M };
const ISLAND_HALF_M = 200_000;
/** Coarse on purpose: the tests check what is drawn, not how finely. */
const OPTIONS = { surfacePixelsPerMm: 2 };

const island: SurfaceOp = {
	id: 'op_1',
	value: 'land',
	shape: [
		Float64Array.from([
			-ISLAND_HALF_M,
			-ISLAND_HALF_M,
			ISLAND_HALF_M,
			-ISLAND_HALF_M,
			ISLAND_HALF_M,
			ISLAND_HALF_M,
			-ISLAND_HALF_M,
			ISLAND_HALF_M,
		]),
	],
	corridorM: 30_000,
	roughness: 1,
};

function svgFor(ops: SurfaceOp[]) {
	const { scene } = deriveMap({
		layers: { surface: ops, relief: [], cover: [], political: [] },
		frame: { quantumM: 10, seed: 7 },
		view: { extent: EXTENT, metersPerMm: METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
	});
	return sceneToSvg(scene, inkStyle.palette.light, OPTIONS);
}

describe('sceneToSvg', () => {
	it('sizes the document in millimeters at the design scale, over open water', () => {
		const svg = svgFor([]);
		expect(svg).toContain(`width="${(EXTENT.maxX - EXTENT.minX) / METERS_PER_MM}mm"`);
		expect(svg).toContain(`fill="${inkStyle.palette.light['water-deep']}"`);
		expect(svg).not.toContain('<image');
	});

	it('draws land and the water near it as images, and nothing as lines', () => {
		const svg = svgFor([island]);
		expect(svg).toContain('<image data-id="surface/');
		expect(svg).toContain('data:image/png;base64,');
		expect(svg).not.toContain('<path');
	});

	it('is deterministic', () => {
		expect(svgFor([island])).toBe(svgFor([island]));
	});
});

describe('sceneToSvg terrain', () => {
	const RANGE_HALF_M = 120_000;
	const range = {
		id: 'op_range',
		value: 'mountains',
		shape: [
			Float64Array.from([
				-RANGE_HALF_M,
				-RANGE_HALF_M,
				RANGE_HALF_M,
				-RANGE_HALF_M,
				RANGE_HALF_M,
				RANGE_HALF_M,
				-RANGE_HALF_M,
				RANGE_HALF_M,
			]),
		],
		corridorM: 30_000,
		roughness: 1,
	};
	const { scene } = deriveMap({
		layers: { surface: [island], relief: [range], cover: [], political: [] },
		frame: { quantumM: 10, seed: 7 },
		view: { extent: EXTENT, metersPerMm: METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
	});
	const svg = sceneToSvg(scene, inkStyle.palette.light, OPTIONS);

	it('draws the tiles north of high ground too: it is lifted up the page', () => {
		const drawn = new Set(svg.match(/data-id="surface\/-?\d+,-?\d+"/g));
		const flat = new Set(svgFor([island]).match(/data-id="surface\/-?\d+,-?\d+"/g));
		expect(drawn.size).toBeGreaterThanOrEqual(flat.size);
		expect(drawn.size).toBeGreaterThanOrEqual(scene.items.length);
	});

	it('is deterministic, and follows the palette', () => {
		expect(sceneToSvg(scene, inkStyle.palette.light, OPTIONS)).toBe(svg);
		expect(sceneToSvg(scene, inkStyle.palette.dark, OPTIONS)).not.toBe(svg);
	});
});

describe('pixelsForMm', () => {
	it('converts millimeters at a given DPI', () => {
		expect(pixelsForMm(25.4, 300)).toBe(300);
	});
});
