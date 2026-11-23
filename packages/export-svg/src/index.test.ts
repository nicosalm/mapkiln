import { deriveInkMap, type SurfaceOp } from '@map/engine';
import { inkStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { pixelsForMm, sceneToSvg } from './index';

const METERS_PER_MM = 10_000;
const HALF_M = 1_000_000;
const EXTENT = { minX: -HALF_M * 2, minY: -HALF_M, maxX: HALF_M * 2, maxY: HALF_M };
const ISLAND_HALF_M = 200_000;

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
	const { scene } = deriveInkMap({
		ops,
		frame: { quantumM: 10, seed: 7 },
		view: { extent: EXTENT, metersPerMm: METERS_PER_MM },
		style: inkStyle,
	});
	return sceneToSvg(scene, inkStyle.palette.light);
}

describe('sceneToSvg', () => {
	it('sizes the document in millimeters at the design scale', () => {
		const svg = svgFor([]);
		expect(svg).toContain(`width="${(EXTENT.maxX - EXTENT.minX) / METERS_PER_MM}mm"`);
		expect(svg).toContain(`fill="${inkStyle.palette.light.water}"`);
	});

	it('draws land, the coast and each water line', () => {
		const svg = svgFor([island]);
		expect(svg).toContain('data-id="coast"');
		expect(svg).toContain('data-id="land"');
		expect(svg).toContain(`fill="${inkStyle.palette.light.paper}"`);
		expect(svg).toContain(`stroke="${inkStyle.palette.light['ink-soft']}"`);
		for (let i = 0; i < inkStyle.echoLines.length; i++)
			expect(svg).toContain(`data-id="echo-${i}"`);
		expect(svg).toContain(`stroke="${inkStyle.palette.light.ink}"`);
	});

	it('is deterministic', () => {
		expect(svgFor([island])).toBe(svgFor([island]));
	});
});

describe('pixelsForMm', () => {
	it('converts millimeters at a given DPI', () => {
		expect(pixelsForMm(25.4, 300)).toBe(300);
	});
});
