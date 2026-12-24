// A land's name gives way to the names of the realms on it, seen closer than the overview (PLAN D141).
import { fantasyPack, inkStyle } from '@map/packs';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import { createCaches, type DeriveInput, deriveMap } from './derive';
import {
	archipelagoAreaNames,
	archipelagoAreas,
	archipelagoRealms,
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
} from './fixtures';
import type { LabelOverrides } from './label-overrides';

const faces = await testFaces();
const SEVERAL_DERIVES_MS = 120_000;
const { polities, political } = archipelagoRealms();
const LAND = 'n_mainland';
const REALM_IDS = polities.map(({ id }) => id);

function named({
	realms = true,
	labels = {},
}: {
	realms?: boolean;
	labels?: LabelOverrides;
} = {}): DeriveInput {
	const names = archipelagoAreaNames();
	return {
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style: inkStyle,
		content: fantasyPack,
		layers: { ...archipelagoWorld(), ...(realms ? { political } : {}) },
		...(realms ? { polities } : {}),
		entities: [...archipelagoAreas(), { id: LAND, type: 'landmass', x: -1_000_000, y: 200_000 }],
		names: { ...names, [LAND]: 'Mainland' },
		labels,
		faces,
	};
}

const hidden = (ids: readonly string[]): LabelOverrides =>
	Object.fromEntries(ids.map((id) => [id, { hidden: true }]));

describe('a land with realms on it', () => {
	it('is told by the derive where a realm’s name is set on it, and still named in the overview and on a print', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const { scene, underRealms } = deriveMap(named(), createCaches());
		expect(underRealms).toEqual([LAND]);
		const has = (labels: typeof scene.labels) =>
			labels?.some(({ provenance }) => provenance[0] === LAND);
		expect(has(scene.overview)).toBe(true);
		expect(has(scene.labels)).toBe(true);
	});

	it('keeps its name with no realm on it, and with every realm’s name hidden', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		expect(deriveMap(named({ realms: false }), createCaches()).underRealms).toBeUndefined();
		const caches = createCaches();
		deriveMap(named(), caches);
		expect(deriveMap(named({ labels: hidden(REALM_IDS) }), caches).underRealms).toBeUndefined();
	});

	it('is not told of where the overview leaves it out: its name would then show nowhere', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		expect(
			deriveMap(named({ labels: hidden([LAND]) }), createCaches()).underRealms,
		).toBeUndefined();
	});
});
