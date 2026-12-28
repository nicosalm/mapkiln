import {
	type AreaOp,
	deriveMap,
	type PointFeature,
	type RouteFeature,
	type SheetInput,
	type SurfaceOp,
} from '@map/engine';
import { fantasyPack, inkStyle } from '@map/packs';
import { GLYPH_STRIDE, groundSource, HALO_REACH_OF_EM, type LabelItem } from '@map/scene';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import {
	colorsOf,
	pieceToSvg,
	pixelsForMm,
	type SvgOptions,
	sceneToSvg,
	surfacePieces,
} from './index';

const METERS_PER_MM = 10_000;
const HALF_M = 1_000_000;
const EXTENT = { minX: -HALF_M * 2, minY: -HALF_M, maxX: HALF_M * 2, maxY: HALF_M };
const ISLAND_HALF_M = 200_000;
/** Coarse on purpose: the tests check what is drawn, not how finely. */
const OPTIONS = { surfacePixelsPerMm: 2 };
/** How finely the backend draws the open sea: pixels across a cell of the sea floor. */
const SEA_PIXELS_PER_CELL = 2;
/** A five-pointed star is an outline through its five points and the corner between each two. */
const STAR_CORNERS = 10;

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

function svgFor(
	ops: SurfaceOp[],
	points: PointFeature[] = [],
	palette = inkStyle.palette.light,
	routes: RouteFeature[] = [],
	options: SvgOptions = {},
) {
	const { scene } = deriveMap({
		layers: { surface: ops, relief: [], cover: [], political: [] },
		points,
		routes,
		frame: { quantumM: 10, seed: 7 },
		view: { extent: EXTENT, metersPerMm: METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
	});
	return sceneToSvg(scene, palette, { ...OPTIONS, ...options });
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

	it('draws only the part asked for, in pixels when asked', () => {
		const { scene } = deriveMap({
			layers: { surface: [island], relief: [], cover: [], political: [] },
			frame: { quantumM: 10, seed: 7 },
			view: { extent: EXTENT, metersPerMm: METERS_PER_MM },
			style: inkStyle,
			content: fantasyPack,
		});
		const whole = sceneToSvg(scene, inkStyle.palette.light, OPTIONS);
		const corner = { minX: 0, minY: 0, maxX: ISLAND_HALF_M, maxY: ISLAND_HALF_M };
		const part = sceneToSvg(scene, inkStyle.palette.light, { ...OPTIONS, bounds: corner });
		expect(part).toContain(`viewBox="0 0 ${ISLAND_HALF_M} ${ISLAND_HALF_M}"`);
		expect(part).toContain(`width="${ISLAND_HALF_M / METERS_PER_MM}mm"`);
		const tiles = (svg: string) => svg.match(/data-id="surface\/[^"]*"/g) ?? [];
		expect(tiles(part).length).toBeGreaterThan(0);
		expect(tiles(part).length).toBeLessThan(tiles(whole).length);
		const sized = sceneToSvg(scene, inkStyle.palette.light, {
			...OPTIONS,
			pixels: { width: 800, height: 400 },
		});
		expect(sized).toContain('width="800" height="400"');
	});

	// Regression: an image's height is a whole number of pixels, so its shape differs a little
	// from the part of the map it shows. Fitted inside, the vectors stood half a pixel short of
	// its top and its bottom, where the surface showed through the sheet's paper.
	it('stretches what it shows over the very pixels asked for, and keeps its shape on paper', () => {
		const { scene } = deriveMap({
			layers: { surface: [island], relief: [], cover: [], political: [] },
			frame: { quantumM: 10, seed: 7 },
			view: { extent: EXTENT, metersPerMm: METERS_PER_MM },
			style: inkStyle,
			content: fantasyPack,
		});
		const sized = sceneToSvg(scene, inkStyle.palette.light, {
			...OPTIONS,
			vectorsOnly: true,
			pixels: { width: 801, height: 400 },
		});
		const root = (svg: string) => svg.slice(0, svg.indexOf('>') + 1);
		expect(root(sized)).toContain('preserveAspectRatio="none"');
		expect(root(sceneToSvg(scene, inkStyle.palette.light, OPTIONS))).not.toContain(
			'preserveAspectRatio',
		);
	});

	// Regression: the open sea was drawn over its floor's grid alone, the land's box and a
	// margin, so on a sheet of the whole world its texture stopped at an edge out at sea.
	it('draws the open sea as far as the document goes, past where its floor is known', () => {
		const { scene } = deriveMap({
			layers: { surface: [island], relief: [], cover: [], political: [] },
			frame: { quantumM: 10, seed: 7 },
			view: { extent: EXTENT, metersPerMm: METERS_PER_MM },
			style: inkStyle,
			content: fantasyPack,
		});
		const floor = scene.sea;
		if (!floor) throw new Error('an island has a sea floor round it');
		// The floor is known round the island alone.
		expect(floor.originI * floor.cellM).toBeGreaterThan(EXTENT.minX);
		const [sea] = surfacePieces(scene, OPTIONS.surfacePixelsPerMm, EXTENT);
		expect(sea?.id).toBe('sea');
		const { bounds, width, height } = sea ?? { bounds: EXTENT, width: 0, height: 0 };
		expect(bounds.minX).toBeLessThanOrEqual(EXTENT.minX);
		expect(bounds.minY).toBeLessThanOrEqual(EXTENT.minY);
		expect(bounds.maxX).toBeGreaterThanOrEqual(EXTENT.maxX);
		expect(bounds.maxY).toBeGreaterThanOrEqual(EXTENT.maxY);
		// As finely as where the floor is known: so many pixels to each of its cells.
		expect(width / ((bounds.maxX - bounds.minX) / floor.cellM)).toBe(SEA_PIXELS_PER_CELL);
		expect(height / ((bounds.maxY - bounds.minY) / floor.cellM)).toBe(SEA_PIXELS_PER_CELL);
		// A document of the island alone keeps the sea its floor is known under.
		const near = {
			minX: -ISLAND_HALF_M,
			minY: -ISLAND_HALF_M,
			maxX: ISLAND_HALF_M,
			maxY: ISLAND_HALF_M,
		};
		expect(surfacePieces(scene, OPTIONS.surfacePixelsPerMm, near)[0]?.bounds).toEqual({
			minX: floor.originI * floor.cellM,
			minY: floor.originJ * floor.cellM,
			maxX: (floor.originI + floor.width) * floor.cellM,
			maxY: (floor.originJ + floor.height) * floor.cellM,
		});
	});

	it('draws the same document from a surface drawn piece by piece elsewhere', () => {
		const { scene } = deriveMap({
			layers: { surface: [island], relief: [], cover: [], political: [] },
			frame: { quantumM: 10, seed: 7 },
			view: { extent: EXTENT, metersPerMm: METERS_PER_MM },
			style: inkStyle,
			content: fantasyPack,
		});
		const { light } = inkStyle.palette;
		const pieces = surfacePieces(scene, OPTIONS.surfacePixelsPerMm, EXTENT);
		expect(pieces[0]?.id).toBe('sea');
		expect(pieces.length).toBeGreaterThan(1);
		const source = groundSource(scene.items, scene.sea, scene.climate);
		// Drawn in any order, as workers finish them, and put back in the order given.
		const drawn = [...pieces]
			.reverse()
			.map(
				(piece) => [piece.id, pieceToSvg(piece, source, scene.terrain, colorsOf(light))] as const,
			);
		const surface = pieces.map(({ id }) => drawn.find(([each]) => each === id)?.[1] ?? '').join('');
		expect(sceneToSvg(scene, light, { ...OPTIONS, surface })).toBe(
			sceneToSvg(scene, light, OPTIONS),
		);
	});

	it('leaves out the surface and the water under it when asked for vectors only', () => {
		const vectors = svgFor([island], [], inkStyle.palette.light, [], { vectorsOnly: true });
		expect(vectors).not.toContain('<image');
		expect(vectors).not.toContain('<rect');
	});

	it('is deterministic', () => {
		expect(svgFor([island])).toBe(svgFor([island]));
	});
});

describe('sceneToSvg marks', () => {
	const town: PointFeature = {
		id: 'e_holt',
		kind: 'settlement',
		classId: 'town',
		x: 20_000,
		y: -30_000,
	};
	const capital: PointFeature = {
		id: 'e_seat',
		kind: 'settlement',
		classId: 'capital',
		x: -60_000,
		y: 40_000,
	};
	const landmark: PointFeature = {
		id: 'e_oak',
		kind: 'site',
		classId: 'landmark',
		x: 90_000,
		y: 90_000,
	};
	const { light, dark } = inkStyle.palette;

	it('draws each settlement and site as vector shapes over the surface, where it stands', () => {
		const svg = svgFor([island], [town, capital, landmark]);
		expect(svg.indexOf('<g data-id="marks">')).toBeGreaterThan(svg.lastIndexOf('<image'));
		for (const { id } of [town, capital, landmark]) expect(svg).toContain(`data-id="point/${id}"`);
		// A town is a ring on its plate; a capital a ring round a star; a landmark a triangle.
		const group = (id: string) =>
			svg.slice(svg.indexOf(`<g data-id="point/${id}"`)).split('</g>')[0] ?? '';
		expect(group(town.id).match(/<circle/g)).toHaveLength(2);
		expect(group(town.id)).toContain(`stroke="${light.symbol}"`);
		expect(group(town.id)).toContain(`fill="${light['symbol-halo']}"`);
		expect(group(capital.id).match(/stroke-width/g)).toHaveLength(1);
		const [star, ...others] =
			group(capital.id).match(/<polygon points="[^"]*" fill="[^"]*"/g) ?? [];
		expect(others).toHaveLength(0);
		expect(star).toContain(`fill="${light.symbol}"`);
		expect(star?.match(/points="([^"]*)"/)?.[1]?.split(' ')).toHaveLength(STAR_CORNERS * 2);
		expect(group(landmark.id).match(/<polygon/g)).toHaveLength(2);
		// Level ground by the sea is drawn where it lies.
		expect(group(town.id)).toMatch(/translate\(20000 -3\d{4}(\.\d+)?\)/);
	});

	it('draws nothing of marks where nothing was put, and follows the palette where something was', () => {
		expect(svgFor([island])).not.toContain('data-id="marks"');
		expect(svgFor([island], [town], dark)).toContain(`stroke="${dark.symbol}"`);
	});

	it('is deterministic', () => {
		expect(svgFor([island], [town, landmark])).toBe(svgFor([island], [town, landmark]));
	});
});

describe('sceneToSvg lines', () => {
	/** The road between the towns is some 25 mm long on paper: a railroad along it has more ties than this. */
	const FEWEST_TIES = 10;
	const WEST = { x: -120_000, y: 20_000 };
	const EAST = { x: 130_000, y: -40_000 };
	const town = (id: string, at: { x: number; y: number }): PointFeature => ({
		id,
		kind: 'settlement',
		classId: 'town',
		...at,
	});
	const road: RouteFeature = {
		id: 'f_road',
		classId: 'road',
		path: Float64Array.from([WEST.x, WEST.y, EAST.x, EAST.y]),
		corridorM: 40_000,
		from: { point: 'e_west' },
		to: { point: 'e_east' },
	};
	const towns = [town('e_west', WEST), town('e_east', EAST)];
	const { light, dark } = inkStyle.palette;
	const style = inkStyle.routes.road;
	if (!style) throw new Error('the style draws roads');
	const { color: track, rim } = style;
	if (!rim) throw new Error('the style gives a road edges');
	const edge = rim.color;
	const widthM = style.widthMm * METERS_PER_MM;
	const rimmedM = widthM + rim.widthMm * METERS_PER_MM * 2;
	const part = (svg: string, id: string) =>
		svg.slice(svg.indexOf(`<g data-id="${id}">`)).split('</g>')[0] ?? '';

	it('draws a road as vector strokes over the surface and under the marks', () => {
		const svg = svgFor([island], towns, light, [road]);
		const lines = svg.indexOf('<g data-id="lines">');
		expect(lines).toBeGreaterThan(svg.lastIndexOf('<image'));
		expect(lines).toBeLessThan(svg.indexOf('<g data-id="marks">'));
		const strokes = part(svg, `route/${road.id}`).match(/<polyline [^>]*>/g) ?? [];
		// A road is a solid line: one stroke for the stretch of it in sight, in its track's color,
		// round at its ends.
		expect(strokes).toHaveLength(1);
		for (const stroke of strokes) {
			expect(stroke).toContain(`stroke="${light[track]}"`);
			expect(stroke).toContain(`stroke-width="${widthM}"`);
			expect(stroke).toContain('stroke-linecap="round"');
			expect(stroke).toContain('fill="none"');
		}
	});

	it('cuts a road where a plateau hides it, and keeps its own ends round', () => {
		// The plateau lies just south of the road, and its top is drawn over the road.
		const HALF_M = 40_000;
		const PLATEAU: AreaOp = {
			id: 'op_plateau',
			value: 'plateau',
			shape: [Float64Array.from([-HALF_M, 0, HALF_M, 0, HALF_M, 2 * HALF_M, -HALF_M, 2 * HALF_M])],
			corridorM: 0,
			roughness: 0,
		};
		const BEHIND_Y = -2_000;
		const past: RouteFeature = {
			id: 'f_past',
			classId: 'road',
			path: Float64Array.from([WEST.x, BEHIND_Y, EAST.x, BEHIND_Y]),
			corridorM: 4_000,
		};
		const { scene } = deriveMap({
			layers: { surface: [island], relief: [PLATEAU], cover: [], political: [] },
			routes: [past],
			frame: { quantumM: 10, seed: 7 },
			view: { extent: EXTENT, metersPerMm: METERS_PER_MM },
			style: inkStyle,
			content: fantasyPack,
		});
		const svg = sceneToSvg(scene, light, OPTIONS);
		// The rims and the track each have two stretches, one on each side of the plateau.
		for (const id of ['rims', `route/${past.id}`]) {
			const drawn = part(svg, id);
			expect(drawn.match(/<polyline [^>]*stroke-linecap="butt"/g), id).toHaveLength(2);
			expect(drawn, id).not.toContain('stroke-linecap="round"');
			// One disc per end of the road, and one wedge per cut.
			expect(drawn.match(/<circle /g), id).toHaveLength(2);
			expect(drawn.match(/<polygon /g), id).toHaveLength(2);
		}
	});

	it('draws a railroad’s ties as strokes of their own width across its line', () => {
		const rails = { ...road, id: 'f_rails', classId: 'railroad' };
		const ties = inkStyle.routes.railroad?.ties;
		if (!ties) throw new Error('the style ties a railroad');
		const svg = svgFor([island], towns, light, [rails]);
		const strokes = part(svg, `route/${rails.id}`).match(/<polyline [^>]*>/g) ?? [];
		const tieWidth = `stroke-width="${ties.widthMm * METERS_PER_MM}"`;
		const across = strokes.filter((stroke) => stroke.includes(tieWidth));
		// The line itself, then a tie for every stretch of it as long as their spacing.
		expect(strokes.length - across.length).toBe(1);
		expect(across.length).toBeGreaterThan(FEWEST_TIES);
		// Each tie is a stroke of two points.
		for (const tie of across) expect(tie).toMatch(/points="[^" ]+ [^" ]+"/);
	});

	// Regression: the rim ran unbroken under the dashes, so a trail looked like a white stripe.
	it('draws a trail in the dashes the scene cuts, each with a rim of its own', () => {
		const trail = { ...road, id: 'f_trail', classId: 'trail' };
		const svg = svgFor([island], towns, light, [trail]);
		const strokes = part(svg, `route/${trail.id}`).match(/<polyline [^>]*>/g) ?? [];
		expect(strokes.length).toBeGreaterThan(1);
		const trailWidthM = (inkStyle.routes.trail?.widthMm ?? 0) * METERS_PER_MM;
		for (const stroke of strokes) expect(stroke).toContain(`stroke-width="${trailWidthM}"`);
		expect(part(svg, 'rims').match(/<polyline [^>]*>/g)).toHaveLength(strokes.length);
	});

	it('draws a trail over open water in dots: strokes too short to see, each round at its ends', () => {
		// From the western town out past the island's shore, far over the sea.
		const OUT_AT_SEA_M = ISLAND_HALF_M * 3;
		const trail: RouteFeature = {
			id: 'f_ferry',
			classId: 'trail',
			path: Float64Array.from([WEST.x, WEST.y, OUT_AT_SEA_M, WEST.y]),
			corridorM: 40_000,
		};
		const svg = svgFor([island], towns, light, [trail]);
		const dots = part(svg, `route/${trail.id}/afloat`).match(/points="[^"]*"/g) ?? [];
		expect(dots.length).toBeGreaterThan(1);
		const trailWidthM = (inkStyle.routes.trail?.widthMm ?? 0) * METERS_PER_MM;
		for (const dot of dots) {
			const [from = '', to = ''] = dot.slice('points="'.length, -1).split(' ');
			const [ax = 0, ay = 0] = from.split(',').map(Number);
			const [bx = 0, by = 0] = to.split(',').map(Number);
			// Far shorter than the line is wide: what shows is the round of its two ends.
			expect(Math.hypot(bx - ax, by - ay)).toBeLessThan(trailWidthM / 10);
		}
		// The road's stretch over water is dashed where its stretch over land is solid.
		const ferry = { ...trail, id: 'f_sea_road', classId: 'road' };
		const overSea = svgFor([island], towns, light, [ferry]);
		expect(part(overSea, `route/${ferry.id}`).match(/<polyline [^>]*>/g)).toHaveLength(1);
		expect(
			(part(overSea, `route/${ferry.id}/afloat`).match(/<polyline [^>]*>/g) ?? []).length,
		).toBeGreaterThan(1);
	});

	it('lays every line’s rim before any line is drawn over it, unbroken and wider than the line', () => {
		const svg = svgFor([island], towns, light, [road]);
		const rims = part(svg, 'rims').match(/<polyline [^>]*>/g) ?? [];
		expect(rims).toHaveLength(1);
		expect(rims[0]).toContain(`stroke="${light[edge]}"`);
		expect(rims[0]).toContain(`stroke-width="${rimmedM}"`);
		expect(svg.indexOf('<g data-id="rims">')).toBeLessThan(
			svg.indexOf(`<g data-id="route/${road.id}">`),
		);
	});

	it('begins and ends the road at the towns it was drawn between', () => {
		const svg = svgFor([island], towns, light, [road]);
		const [rim = ''] = part(svg, 'rims').match(/points="[^"]*"/g) ?? [];
		const points = rim.slice('points="'.length, -1).split(' ');
		const [firstX, firstY] = (points[0] ?? '').split(',').map(Number);
		const [lastX] = (points.at(-1) ?? '').split(',').map(Number);
		expect(firstX).toBe(WEST.x);
		// Drawn where its ground is drawn: at the town's place, or up the page from it.
		expect(firstY).toBeLessThanOrEqual(WEST.y);
		expect(lastX).toBe(EAST.x);
	});

	it('writes an id the document made up as text and nothing else, whatever is in it', () => {
		// A document from elsewhere may call a route or a name anything at all.
		const odd = '"><script>alert(1)</script><g data-id="';
		const named = "&<'>";
		const svg = svgFor([island], [town(named, WEST), town('e_east', EAST)], light, [
			{ ...road, id: odd, from: { point: named } },
		]);
		expect(svg).not.toContain('<script');
		expect(svg).toContain(
			'<g data-id="route/&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;&lt;g data-id=&quot;">',
		);
		expect(svg).toContain('<g data-id="point/&amp;&lt;\'&gt;" transform=');
		// Every mark of markup is one the export wrote: as many elements closed as opened.
		const opened = svg.match(/<[a-z]/g)?.length ?? 0;
		const closed = (svg.match(/<\/[a-z]/g)?.length ?? 0) + (svg.match(/\/>/g)?.length ?? 0);
		expect(opened).toBe(closed);
	});

	it('draws nothing of lines where no road was drawn, and follows the palette where one was', () => {
		expect(svgFor([island], towns)).not.toContain('data-id="lines"');
		const svg = svgFor([island], towns, dark, [road]);
		expect(part(svg, `route/${road.id}`)).toContain(`stroke="${dark[track]}"`);
		expect(part(svg, 'rims')).toContain(`stroke="${dark[edge]}"`);
	});

	it('is deterministic', () => {
		expect(svgFor([island], towns, light, [road])).toBe(svgFor([island], towns, light, [road]));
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

describe('sceneToSvg labels', () => {
	const town: PointFeature = {
		id: 'e_holt',
		kind: 'settlement',
		classId: 'town',
		x: 20_000,
		y: -30_000,
	};
	const { light } = inkStyle.palette;
	const named = async (names: Record<string, string>, sheet?: SheetInput) => {
		const faces = await testFaces();
		const { scene } = deriveMap({
			layers: { surface: [island], relief: [], cover: [], political: [] },
			points: [town],
			names,
			faces,
			...(sheet ? { sheet } : {}),
			frame: { quantumM: 10, seed: 7 },
			view: { extent: EXTENT, metersPerMm: METERS_PER_MM },
			style: inkStyle,
			content: fantasyPack,
		});
		return { scene, faces, svg: sceneToSvg(scene, light, { ...OPTIONS, faces }) };
	};

	it('draws each name over everything else as its glyphs’ outlines, its halo the same outlines stroked under the ink', async () => {
		const { scene, svg } = await named({ e_holt: 'Holt' });
		const [label] = scene.labels ?? [];
		if (!label) throw new Error('the town has a label');
		expect(svg.indexOf('<g data-id="labels">')).toBeGreaterThan(svg.indexOf('<g data-id="marks">'));
		const group = svg.slice(svg.indexOf('<g data-id="label/e_holt"')).split('</g>')[0] ?? '';
		expect(group).toContain('data-name="Holt"');
		expect(group).toContain(`fill="${light.symbol}"`);
		const halos = svg.slice(svg.indexOf('<g data-id="labels/halos">')).split('</g>')[0] ?? '';
		expect(halos).toContain(`fill="${light['symbol-halo']}"`);
		expect(halos).toContain(`stroke="${light['symbol-halo']}"`);
		expect(halos).toContain(`stroke-width="${2 * (label.halo?.widthM ?? 0)}"`);
		// Solid: letters set close overlap each other's halos.
		expect(halos).not.toContain('opacity');
		expect(halos.match(/<path d="([^"]*)"/)?.[1]).toBe(group.match(/<path d="([^"]*)"/)?.[1]);
		// Every point of the outlines lies inside what the label covers, about where it is drawn.
		const values =
			(group.match(/<path d="([^"]*)"/)?.[1] ?? '').match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
		expect(values.length).toBeGreaterThan(0);
		const anchorY = label.y - label.heightM * scene.terrain.liftPerM;
		for (let k = 0; k + 1 < values.length; k += 2) {
			const x = (values[k] ?? 0) - label.x;
			const y = (values[k + 1] ?? 0) - anchorY;
			expect(x).toBeGreaterThanOrEqual(label.bounds.minX);
			expect(x).toBeLessThanOrEqual(label.bounds.maxX);
			expect(y).toBeGreaterThanOrEqual(label.bounds.minY);
			expect(y).toBeLessThanOrEqual(label.bounds.maxY);
		}
		// One outline begins for every glyph with ink: H, o and l have one each, t one.
		expect(group.match(/M/g)?.length).toBeGreaterThanOrEqual(label.glyphs.length / GLYPH_STRIDE);
	});

	// Regression: each label's halo was stroked with its own ink, so where names overlapped a later
	// one's halo covered an earlier one's ink, which the screen, drawing every halo first, never does.
	it('lays every halo under every ink, as the screen does where names overlap', async () => {
		const { scene, faces } = await named({ e_holt: 'Holt' });
		const [label] = scene.labels ?? [];
		if (!label) throw new Error('the town has a label');
		const twin = { ...label, id: 'label/twin', key: 'twin' };
		const svg = sceneToSvg({ ...scene, labels: [label, twin] }, light, { ...OPTIONS, faces });
		const halos = svg.indexOf('<g data-id="labels/halos">');
		expect(halos).toBeGreaterThan(-1);
		const halosEnd = svg.indexOf('</g>', halos);
		expect(svg.slice(halos, halosEnd).match(/<path /g)).toHaveLength(2);
		expect(svg.indexOf('<g data-id="label/e_holt"')).toBeGreaterThan(halosEnd);
		expect(svg.indexOf('<g data-id="label/twin"')).toBeGreaterThan(halosEnd);
	});

	// Regression: a name set small kept the full halo in export, while the screen, whose glyph
	// fields reach only so far past the ink, drew it narrower.
	it('reaches a halo no further past the ink than the screen can draw it', async () => {
		const { scene, faces } = await named({ e_holt: 'Holt' });
		const [label] = scene.labels ?? [];
		if (!label?.halo) throw new Error('the town has a haloed label');
		const small = { ...label, halo: { ...label.halo, widthM: label.emM } };
		const svg = sceneToSvg({ ...scene, labels: [small] }, light, { ...OPTIONS, faces });
		const halos = svg.slice(svg.indexOf('<g data-id="labels/halos">')).split('</g>')[0] ?? '';
		expect(halos).toContain(`stroke-width="${2 * label.emM * HALO_REACH_OF_EM}"`);
	});

	it('turns each glyph the way its baseline runs: a capital laid up the page lies across it', async () => {
		const { scene, faces } = await named({ e_holt: 'Holt' });
		const face = faces.get('kiln-sans-regular');
		if (!face) throw new Error('the faces hold a regular');
		const glyph = face.glyphOf('I'.codePointAt(0) ?? 0);
		const emM = 30_000;
		const upright: LabelItem = {
			id: 'label/i',
			provenance: ['i'],
			key: 'i',
			text: 'I',
			x: 0,
			y: 0,
			heightM: 0,
			face: 'kiln-sans-regular',
			emM,
			color: 'symbol',
			glyphs: Float64Array.from([glyph, 0, 0, 1, 0]),
			bounds: { minX: -emM, minY: -emM, maxX: emM, maxY: emM },
		};
		/** How wide and how tall the outlines a label is written with spread. */
		const spread = (label: LabelItem): [number, number] => {
			const svg = sceneToSvg({ ...scene, labels: [label] }, light, { ...OPTIONS, faces });
			const group = svg.slice(svg.indexOf('<g data-id="label/i"')).split('</g>')[0] ?? '';
			const values =
				(group.match(/<path d="([^"]*)"/)?.[1] ?? '').match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
			const xs = values.filter((_, k) => k % 2 === 0);
			const ys = values.filter((_, k) => k % 2 === 1);
			return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
		};
		const [stem, tall] = spread(upright);
		expect(tall).toBeGreaterThan(stem * 2);
		// Read upward: along its baseline is up the page, and down from it is to the right.
		const [across, high] = spread({ ...upright, glyphs: Float64Array.from([glyph, 0, 0, 0, -1]) });
		const ROUNDING_M = 0.2;
		expect(Math.abs(across - tall)).toBeLessThanOrEqual(ROUNDING_M);
		expect(Math.abs(high - stem)).toBeLessThanOrEqual(ROUNDING_M);
	});

	it('writes a name as text and nothing else, whatever is in it', async () => {
		const { svg } = await named({ e_holt: 'Holt <&> "Wick"' });
		expect(svg).toContain('data-name="Holt &lt;&amp;&gt; &quot;Wick&quot;"');
		expect(svg).not.toContain('<&>');
	});

	it('lays the sheet over the names, its marks under its words, in vectors only as well', async () => {
		const { scene, faces, svg } = await named(
			{ e_holt: 'Holt' },
			{ parts: ['frame', 'title', 'north', 'scale'], title: 'Kestria', units: 'km' },
		);
		const sheet = svg.indexOf('<g data-id="sheet">');
		expect(sheet).toBeGreaterThan(svg.indexOf('<g data-id="labels">'));
		expect(svg.indexOf('<g data-id="sheet/marks">')).toBeGreaterThan(sheet);
		expect(svg.indexOf('<g data-id="sheet/labels">')).toBeGreaterThan(
			svg.indexOf('<g data-id="sheet/marks">'),
		);
		expect(svg).toContain('data-name="KESTRIA"');
		const frame = svg.slice(svg.indexOf('<g data-id="sheet/frame"')).split('</g>')[0] ?? '';
		expect(frame).toContain(`fill="${light.paper}"`);
		expect(frame).toContain(`fill="${light.symbol}"`);
		const vectors = sceneToSvg(scene, light, { ...OPTIONS, faces, vectorsOnly: true });
		expect(vectors).toContain('<g data-id="sheet">');
		expect(vectors).toContain('data-name="KESTRIA"');
	});

	it('cuts the map where the sheet’s frame does, and the sheet not at all', async () => {
		const parts = { title: 'Kestria', units: 'km' as const };
		const { svg } = await named({ e_holt: 'Holt' }, { parts: ['frame', 'title'], ...parts });
		const clip = svg.indexOf('<g clip-path="url(#sheet-cut)">');
		expect(svg).toMatch(
			/<clipPath id="sheet-cut"><rect x="-2000000" y="-1000000" width="4000000" height="2000000"\/><\/clipPath>/,
		);
		expect(clip).toBeGreaterThan(-1);
		expect(svg.indexOf('<g data-id="labels">')).toBeGreaterThan(clip);
		// The sheet is drawn after the cut map closes, outside it.
		expect(svg.lastIndexOf('</g><g data-id="sheet">')).toBeGreaterThan(
			svg.indexOf('<g data-id="labels">'),
		);
		const { svg: unframed } = await named({ e_holt: 'Holt' }, { parts: ['title'], ...parts });
		expect(unframed).not.toContain('clip-path');
	});

	it('draws no label without the faces it is set in', async () => {
		const { scene } = await named({ e_holt: 'Holt' });
		expect(sceneToSvg(scene, light, OPTIONS)).not.toContain('data-id="labels"');
	});

	it('is deterministic', async () => {
		const { scene, faces } = await named({ e_holt: 'Holt' });
		expect(sceneToSvg(scene, light, { ...OPTIONS, faces })).toBe(
			sceneToSvg(scene, light, { ...OPTIONS, faces }),
		);
	});
});

describe('pixelsForMm', () => {
	it('converts millimeters at a given DPI', () => {
		expect(pixelsForMm(25.4, 300)).toBe(300);
	});
});
