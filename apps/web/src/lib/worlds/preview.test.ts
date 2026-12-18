import { type DeriveInput, deriveMap } from '@map/engine';
import { FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from '@map/engine/fixtures';
import { atlasStyle, fantasyPack, inkStyle } from '@map/packs';
import { groundSource, type Scene, surfaceRaster } from '@map/scene';
import { describe, expect, it } from 'vitest';
import { PICTURE_FORMAT } from './picture-format';
import { drawPreview, PREVIEW, previewBounds, previewColors, previewKey } from './preview';

const ISLAND = { x: 600_000, y: -300_000, halfWidth: 600_000, halfHeight: 200_000 };
const ASPECT = PICTURE_FORMAT.widthPx / PICTURE_FORMAT.heightPx;
const CHANNELS = 4;

function rectangle(x: number, y: number, halfWidth: number, halfHeight: number): Float64Array {
	return Float64Array.from([
		x - halfWidth,
		y - halfHeight,
		x + halfWidth,
		y - halfHeight,
		x + halfWidth,
		y + halfHeight,
		x - halfWidth,
		y + halfHeight,
	]);
}

function land(id: string, x: number, y: number, halfWidth: number, halfHeight: number) {
	return {
		id,
		value: 'land' as const,
		shape: [rectangle(x, y, halfWidth, halfHeight)],
		corridorM: 20_000,
		roughness: 1,
	};
}

function input(surface: DeriveInput['layers']['surface'], style = atlasStyle): DeriveInput {
	return {
		layers: { surface, relief: [], cover: [], political: [] },
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style,
		content: fantasyPack,
	};
}

const island = input([land('op_island', ISLAND.x, ISLAND.y, ISLAND.halfWidth, ISLAND.halfHeight)]);
const { scene } = deriveMap(island);
const always = async () => true;

describe('a world’s picture', () => {
	it('frames the land with clear water round it, as wide for its height as the picture', () => {
		const bounds = previewBounds(scene);
		const width = bounds.maxX - bounds.minX;
		const height = bounds.maxY - bounds.minY;
		expect(width / height).toBeCloseTo(ASPECT, 6);
		// The island is three times as wide as it is tall: its width sets the frame.
		const landWidth = ISLAND.halfWidth * 2;
		expect(width).toBeGreaterThan(landWidth * 1.1);
		expect(width).toBeLessThan(landWidth * 1.5);
		expect((bounds.minX + bounds.maxX) / 2).toBeCloseTo(ISLAND.x, -5);
		expect((bounds.minY + bounds.maxY) / 2).toBeCloseTo(ISLAND.y, -5);
		// All of the land is inside, with a margin either side.
		expect(bounds.minX).toBeLessThan(ISLAND.x - ISLAND.halfWidth);
		expect(bounds.maxX).toBeGreaterThan(ISLAND.x + ISLAND.halfWidth);
	});

	it('takes a tall land by its height', () => {
		const tall = deriveMap(input([land('op_tall', 0, 0, 100_000, 400_000)])).scene;
		const bounds = previewBounds(tall);
		expect(bounds.maxY - bounds.minY).toBeGreaterThan(800_000);
		expect((bounds.maxX - bounds.minX) / (bounds.maxY - bounds.minY)).toBeCloseTo(ASPECT, 6);
	});

	it('shows no less than the map holds detail for, however small the land', () => {
		const islet = deriveMap(input([land('op_islet', 0, 0, 40_000, 40_000)])).scene;
		const bounds = previewBounds(islet);
		const worldWidth = FIXTURE_EXTENT.maxX - FIXTURE_EXTENT.minX;
		expect(bounds.maxX - bounds.minX).toBeCloseTo(worldWidth * PREVIEW.leastShare, 0);
	});

	it('stays inside the world, which ends at its edge whatever the map draws past it', () => {
		const within = (bounds: typeof FIXTURE_EXTENT) => {
			expect(bounds.minX).toBeGreaterThanOrEqual(FIXTURE_EXTENT.minX);
			expect(bounds.minY).toBeGreaterThanOrEqual(FIXTURE_EXTENT.minY);
			expect(bounds.maxX).toBeLessThanOrEqual(FIXTURE_EXTENT.maxX);
			expect(bounds.maxY).toBeLessThanOrEqual(FIXTURE_EXTENT.maxY);
		};
		// Land across the world's south edge, framed with the sheet's frame shown and without.
		const across = [land('op_across', 0, FIXTURE_EXTENT.maxY, 500_000, 300_000)];
		within(previewBounds(deriveMap(input(across)).scene));
		const framed = deriveMap({
			...input(across),
			sheet: { parts: ['frame'], title: 'Kestria', units: 'km' },
		}).scene;
		within(previewBounds(framed));
		// Land as wide as the world is the world, no wider.
		const wide = [land('op_wide', 0, 0, (FIXTURE_EXTENT.maxX - FIXTURE_EXTENT.minX) / 2, 200_000)];
		expect(previewBounds(deriveMap(input(wide)).scene)).toEqual(FIXTURE_EXTENT);
	});

	it('shows the whole world while there is no land', () => {
		expect(previewBounds(deriveMap(input([])).scene)).toEqual(FIXTURE_EXTENT);
	});

	it('is drawn in every color scheme, a band of rows at a time, as the picture drawn at once', async () => {
		let bands = 0;
		const pixels = await drawPreview(scene, atlasStyle, async () => {
			bands += 1;
			return true;
		});
		expect(bands).toBe(2 * Math.ceil(PICTURE_FORMAT.heightPx / PREVIEW.bandRows));
		const size = PICTURE_FORMAT.widthPx * PICTURE_FORMAT.heightPx * CHANNELS;
		expect(pixels?.light.length).toBe(size);
		expect(pixels?.dark.length).toBe(size);
		// Land in the middle, sea in a corner, and the two schemes are different pictures.
		const at = (picture: Uint8Array | undefined, column: number, row: number) =>
			Array.from(picture?.subarray((row * PICTURE_FORMAT.widthPx + column) * CHANNELS) ?? []).slice(
				0,
				3,
			);
		const middle = [PICTURE_FORMAT.widthPx / 2, PICTURE_FORMAT.heightPx / 2] as const;
		expect(at(pixels?.light, ...middle)).not.toEqual(at(pixels?.light, 2, 2));
		expect(at(pixels?.light, 2, 2)).not.toEqual(at(pixels?.dark, 2, 2));
		// One row from the middle of the light picture, drawn on its own, is the same row.
		const row = PICTURE_FORMAT.heightPx / 2;
		const alone = surfaceRaster(
			groundSource(scene.items, scene.sea, scene.climate),
			scene.terrain,
			previewColors(atlasStyle, 'light'),
			previewBounds(scene),
			PICTURE_FORMAT.widthPx,
			PICTURE_FORMAT.heightPx,
			{ from: row, to: row + 1 },
		);
		const start = row * PICTURE_FORMAT.widthPx * CHANNELS;
		expect(pixels?.light.subarray(start, start + alone.length)).toEqual(alone);
	});

	it('gives no picture once it is no longer wanted, and stops drawing there', async () => {
		let asked = 0;
		const pixels = await drawPreview(scene, atlasStyle, async () => {
			asked += 1;
			return asked < 3;
		});
		expect(pixels).toBeUndefined();
		expect(asked).toBe(3);
	});

	it('is the same picture for the same map, whatever is named, zoned, settled or drawn on it, and another for another map', () => {
		const named = { ...island, entities: [{ id: 'e_1', type: 'landmass' as const, x: 0, y: 0 }] };
		expect(previewKey(named)).toBe(previewKey(island));
		const [stroke] = island.layers.surface;
		const zoned = {
			...named,
			zones: [
				{
					id: 'e_field',
					classId: 'area',
					ops: [{ id: 'zop_1', shape: stroke?.shape ?? [], adds: true }],
					stand: { x: ISLAND.x, y: ISLAND.y },
				},
			],
		};
		expect(previewKey(zoned)).toBe(previewKey(island));
		// Nor do a settlement and a road change it: the picture shows the land, not what is put on it.
		const settled = {
			...zoned,
			points: [
				{ id: 'e_holt', kind: 'settlement' as const, classId: 'town', x: ISLAND.x, y: ISLAND.y },
			],
			routes: [
				{
					id: 'f_road',
					classId: 'road',
					path: Float64Array.from([ISLAND.x, ISLAND.y, ISLAND.x + 100_000, ISLAND.y]),
					corridorM: 20_000,
					from: { point: 'e_holt' },
				},
			],
		};
		expect(previewKey(settled)).toBe(previewKey(island));
		expect(previewKey(input(island.layers.surface, inkStyle))).not.toBe(previewKey(island));
		expect(previewKey({ ...island, settings: { 'weather.rain': 0 } })).not.toBe(previewKey(island));
		const more = input([...island.layers.surface, land('op_more', 0, 0, 50_000, 50_000)]);
		expect(previewKey(more)).not.toBe(previewKey(island));
		expect(previewKey(island).startsWith(`${PREVIEW.version}:`)).toBe(true);
	});

	it('draws nothing it was not asked to keep still for', async () => {
		const before = structuredClone(scene.items[0]?.heights);
		await drawPreview(scene as Scene, atlasStyle, always);
		expect(scene.items[0]?.heights).toEqual(before);
	});
});
