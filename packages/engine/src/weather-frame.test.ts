import { fantasyPack, inkStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { createCaches, type DeriveInput, deriveMap } from './derive';
import { archipelagoWorld, FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from './fixtures';

/** How far past the land a trimmed world still runs, as a share of the land's size. */
const SEA_MARGIN = 0.25;

const layers = archipelagoWorld();

function landBounds() {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const op of layers.surface) {
		for (const ring of op.shape) {
			for (let i = 0; i + 1 < ring.length; i += 2) {
				minX = Math.min(minX, ring[i] as number);
				maxX = Math.max(maxX, ring[i] as number);
				minY = Math.min(minY, ring[i + 1] as number);
				maxY = Math.max(maxY, ring[i + 1] as number);
			}
		}
	}
	return { minX, minY, maxX, maxY };
}

const input = (view: DeriveInput['view']): DeriveInput => ({
	layers,
	frame: FIXTURE_FRAME,
	view,
	style: inkStyle,
	content: fantasyPack,
});

describe('a world whose edges moved in over open sea', () => {
	it('keeps its rivers and its climate when its weather is worked out within the frame it had', () => {
		const land = landBounds();
		const margin = Math.max(land.maxX - land.minX, land.maxY - land.minY) * SEA_MARGIN;
		const trimmed = {
			minX: Math.max(FIXTURE_EXTENT.minX, land.minX - margin),
			minY: Math.max(FIXTURE_EXTENT.minY, land.minY - margin),
			maxX: Math.min(FIXTURE_EXTENT.maxX, land.maxX + margin),
			maxY: Math.min(FIXTURE_EXTENT.maxY, land.maxY + margin),
		};
		expect(trimmed).not.toEqual(FIXTURE_EXTENT);
		const whole = createCaches();
		const before = deriveMap(
			input({ extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM }),
			whole,
		);
		const cropped = createCaches();
		const after = deriveMap(
			input({ extent: trimmed, weather: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM }),
			cropped,
		);
		const courses = (caches: typeof whole) => caches.watercourses.last?.watershed.courses;
		expect(courses(cropped)).toEqual(courses(whole));
		expect(after.scene.climate).toEqual(before.scene.climate);
	});
});
