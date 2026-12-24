import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { deriveMap } from '@map/engine';
import {
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
} from '@map/engine/fixtures';
import { atlasStyle, fantasyPack } from '@map/packs';
import { CAMERA, PICTURE, readPieceArt } from '@map/pieces';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import { sceneToSvg } from './index';

const art = readPieceArt(
	inflateSync(readFileSync(new URL('../../pieces/art/pieces.bin', import.meta.url))),
);
const palette = atlasStyle.palette.light;
const faces = await testFaces();
const { scene } = deriveMap({
	frame: FIXTURE_FRAME,
	view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
	style: atlasStyle,
	content: fantasyPack,
	layers: { ...archipelagoWorld(), political: [] },
	pieces: [
		{ id: 'e_one', classId: 'army', x: -900_000, y: 200_000, color: 1 },
		{ id: 'e_two', classId: 'army', x: -600_000, y: 200_000, color: 1 },
		{ id: 'e_"<three>', classId: 'dragon', x: -600_000, y: -300_000 },
	],
	names: { e_one: 'First', e_two: 'Second' },
	faces,
});
const drawn = (options: Parameters<typeof sceneToSvg>[2]) =>
	sceneToSvg(scene, palette, { vectorsOnly: true, faces, ...options });
const images = (svg: string) => [...svg.matchAll(/<image [^>]*>/g)].map(([image]) => image);
const attribute = (image: string, name: string) =>
	Number(new RegExp(`${name}="([^"]+)"`).exec(image)?.[1]);

describe('pieces in an export', () => {
	const svg = drawn({ pieces: { art, scheme: 'light' } });

	it('are each drawn with their foot where their ground is drawn', () => {
		const items = scene.pieces ?? [];
		expect(images(svg)).toHaveLength(items.length);
		images(svg).forEach((image, i) => {
			const item = items[i];
			if (!item) throw new Error('More pictures than pieces');
			const width = attribute(image, 'width');
			expect(width).toBeCloseTo(item.sizeM);
			expect(attribute(image, 'x') + PICTURE.footX * width).toBeCloseTo(item.x);
			const footY = item.y - item.heightM * scene.terrain.liftPerM;
			expect(attribute(image, 'y') + CAMERA[item.look].footY * width).toBeCloseTo(footY);
		});
	});

	it('share a picture where they look alike, and carry their names', () => {
		const pictures = images(svg).map((image) => /href="([^"]+)"/.exec(image)?.[1]);
		expect(new Set(pictures).size).toBe(2);
		expect(svg).toContain('data-name="First"');
	});

	it('have each name’s halo right under its own letters, so that a name in front lies whole over one behind', () => {
		const group = svg.slice(svg.indexOf('data-id="pieces/names"'));
		expect(svg).not.toContain('pieces/names/halos');
		const paths = [...group.matchAll(/<path [^>]*>/g)].map(([path]) => path.includes('stroke='));
		expect(paths).toEqual([true, false, true, false]);
	});

	it('are written as text and never as markup, whatever a document calls them', () => {
		expect(svg).not.toContain('<three>');
	});

	it('are left out without their art', () => {
		expect(images(drawn({}))).toEqual([]);
	});
});
