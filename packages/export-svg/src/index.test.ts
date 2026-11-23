import { deriveMap, type SurfaceOp } from '@map/engine';
import { fantasyPack, inkStyle } from '@map/packs';
import type { Scene } from '@map/scene';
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
	const { scene } = deriveMap({
		layers: { surface: ops, relief: [], cover: [] },
		frame: { quantumM: 10, seed: 7 },
		view: { extent: EXTENT, metersPerMm: METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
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

describe('sceneToSvg marks', () => {
	const square = Float64Array.from([0, 0, 1000, 0, 1000, -1000, 0, -1000]);
	const ink = { color: 'ink', widthMm: 0.2 } as const;
	const scene: Scene = {
		metersPerMm: METERS_PER_MM,
		extent: EXTENT,
		items: [
			{
				kind: 'marks',
				id: 'marks/0',
				layer: 'marks',
				styles: [
					{ fill: 'paper', shadeFill: 'shade', stroke: ink },
					{ fill: 'paper', shadeFill: 'shade', stroke: { ...ink, widthMm: 0.1 } },
				],
				marks: [
					{ style: 0, body: square, shade: [square], lines: [square] },
					{ style: 1, body: square, lines: [square] },
				],
				provenance: [],
			},
			{
				kind: 'path',
				id: 'land',
				layer: 'land',
				rings: [square],
				closed: true,
				fill: 'paper',
				provenance: [],
			},
		],
	};
	const svg = sceneToSvg(scene, inkStyle.palette.light);
	const marks = svg.slice(svg.indexOf('marks/0'));

	it('draws land before the marks standing on it, whatever the item order', () => {
		expect(svg.indexOf('data-id="land"')).toBeLessThan(svg.indexOf('marks/0'));
	});

	it('draws each mark whole (body, shade, lines) before the next', () => {
		const order = [
			marks.indexOf(`fill="${inkStyle.palette.light.paper}"`),
			marks.indexOf(`fill="${inkStyle.palette.light.shade}"`),
			marks.indexOf('stroke-width="2000"'),
			marks.lastIndexOf(`fill="${inkStyle.palette.light.paper}"`),
			marks.indexOf('stroke-width="1000"'),
		];
		expect(order.every((at) => at >= 0)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
	});
});

describe('pixelsForMm', () => {
	it('converts millimeters at a given DPI', () => {
		expect(pixelsForMm(25.4, 300)).toBe(300);
	});
});
