import { fantasyPack, inkStyle } from '@map/packs';
import type { LabelItem } from '@map/scene';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import { createCaches, type DeriveInput, deriveMap } from './derive';
import {
	archipelagoAreaNames,
	archipelagoAreas,
	archipelagoLineNames,
	archipelagoNamedRoad,
	archipelagoNames,
	archipelagoRealms,
	archipelagoRivers,
	archipelagoRoutes,
	archipelagoSettlements,
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
} from './fixtures';
import type { LabelOverrides } from './label-overrides';
import { nameCrowdedOut } from './name-hold';
import type { PointFeature } from './points';

const faces = await testFaces();
const SEVERAL_DERIVES_MS = 120_000;
const realms = archipelagoRealms();
/** The archipelago's named road, which runs east from (-300 km, -400 km) for 300 km. */
const ROAD = 'e_long';
/** Villages packed about Holt, more than the ground round them has room to name. */
const PACKED = 24;
const PACKED_SPACING_M = 9_000;
/** Hamlets along the named road, closer together than its name is long. */
const ALONG = 6;
const ALONG_SPACING_M = 55_000;

function packed(): PointFeature[] {
	const ROW = 6;
	const villages = Array.from({ length: PACKED }, (_, k) => ({
		id: `v_${k}`,
		kind: 'settlement' as const,
		classId: 'village',
		x: -320_000 + (k % ROW) * PACKED_SPACING_M,
		y: 20_000 + Math.floor(k / ROW) * PACKED_SPACING_M,
	}));
	const hamlets = Array.from({ length: ALONG }, (_, k) => ({
		id: `h_${k}`,
		kind: 'settlement' as const,
		classId: 'village',
		x: -290_000 + k * ALONG_SPACING_M,
		y: -400_000,
	}));
	return [...villages, ...hamlets];
}

function crowded(labels: LabelOverrides = {}): DeriveInput {
	const villages = packed();
	return {
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
		layers: { ...archipelagoWorld(), political: realms.political },
		polities: realms.polities,
		points: [...archipelagoSettlements(), ...villages],
		routes: [...archipelagoRoutes(), archipelagoNamedRoad()],
		entities: [...archipelagoRivers(), ...archipelagoAreas()],
		names: {
			...archipelagoNames(),
			...archipelagoLineNames(),
			...archipelagoAreaNames(),
			[ROAD]: 'The Kings Road',
			...Object.fromEntries(villages.map(({ id }, k) => [id, `Thistlewick ${k}`])),
		},
		labels,
		faces,
	};
}

/** What a label draws, whatever its key. */
function drawn({ key: _key, ...rest }: LabelItem) {
	return rest;
}

describe('names the map has no room for', () => {
	it('are told by the derive, in order, and none that it set', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const { scene, crowdedOut = [] } = deriveMap(crowded(), createCaches());
		expect(crowdedOut.length).toBeGreaterThan(0);
		expect(crowdedOut).toEqual([...crowdedOut].sort());
		const set = new Set((scene.labels ?? []).map(({ provenance }) => provenance[0]));
		for (const id of crowdedOut) expect(set.has(id)).toBe(false);
		expect(crowdedOut).toContain(ROAD);
		// Every named thing is set or told: none goes missing without a word.
		const named = Object.keys(crowded().names ?? {});
		for (const id of named) expect(set.has(id) || crowdedOut.includes(id)).toBe(true);
	});

	it('stand, put by hand where they would stand by themselves, just as that is shown', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const { crowdedOut = [] } = deriveMap(crowded(), caches);
		const village = crowdedOut.find((id) => id.startsWith('v_'));
		if (!village) throw new Error('every village was named');
		for (const id of [village, ROAD]) {
			deriveMap(crowded(), caches);
			const shown = nameCrowdedOut(crowded(), caches, id);
			if (!shown) throw new Error(`no place shown for ${id}`);
			const { scene, crowdedOut: still = [] } = deriveMap(
				crowded({ [id]: { held: shown.held } }),
				caches,
			);
			const label = scene.labels?.find((each) => each.id === `label/${id}`);
			expect(label && drawn(label)).toEqual(shown.labels[0] && drawn(shown.labels[0]));
			expect(still).not.toContain(id);
		}
	});

	it('are none when every name has room', { timeout: SEVERAL_DERIVES_MS }, () => {
		const { political, polities } = archipelagoRealms();
		const { crowdedOut } = deriveMap(
			{
				frame: FIXTURE_FRAME,
				view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
				style: inkStyle,
				content: fantasyPack,
				layers: { ...archipelagoWorld(), political },
				polities,
				points: archipelagoSettlements(),
				names: archipelagoNames(),
				faces,
			},
			createCaches(),
		);
		expect(crowdedOut).toBeUndefined();
	});
});
