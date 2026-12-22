import { fantasyPack, inkStyle } from '@map/packs';
import type { Bounds, LabelItem, Scene } from '@map/scene';
import { testFaces } from '@map/text/testing';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AreaLabelCache } from './area-labels';
import { createCaches, type DeriveInput, deriveMap, type EngineCaches } from './derive';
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
import { type LabelOverrides, PLACES_ROUND_A_MARK } from './label-overrides';
import { LabelCache } from './labels';
import { LineLabelCache } from './line-labels';
import { nameHeldAt } from './name-hold';
import { PLACES, thingsAt } from './places';
import type { PointFeature } from './points';
import { boxesMeet, boxGap, inkBoxes } from './test-labels';

const faces = await testFaces();
const MM = FIXTURE_METERS_PER_MM;
const SEVERAL_DERIVES_MS = 120_000;
const realms = archipelagoRealms();
const CALDMOOR = 'settled_0';
const HOLT = 'settled_2';
const ESK = 'n_esk';
const ROAD = 'e_long';
const WENDS = 'n_wends';
/**
 * How far from a name nudged by hand a name it moves may lie, on paper: a neighbor it pushes
 * aside, and one that neighbor pushes in turn. Over 3,240 nudges on ten crowded maps, 26 mm at
 * the most; nine in ten moved nothing farther than 5 mm, and more than half moved nothing.
 */
const NUDGE_REACH_MM = 40;

/** Villages and towns scattered over the continent's middle, by a seeded hash: a crowded map. */
function crowd(count: number, seed: number): PointFeature[] {
	let state = seed;
	const next = () => {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
		return state / 2_147_483_648;
	};
	const TOWN_EVERY = 7;
	return Array.from({ length: count }, (_, k) => ({
		id: `v_${k}`,
		kind: 'settlement' as const,
		classId: k % TOWN_EVERY === 0 ? 'town' : 'village',
		x: -1_000_000 + next() * 900_000,
		y: -300_000 + next() * 600_000,
	}));
}

const CROWD_NAMES = ['Pell', 'Roke', 'Ashby', 'Tull', 'Merrow', 'Fane', 'Hollin'];

/** The archipelago with every name it has, and what its labels are told beside its style. */
function named(labels: LabelOverrides = {}, more: Partial<DeriveInput> = {}): DeriveInput {
	return {
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: MM },
		style: inkStyle,
		content: fantasyPack,
		layers: { ...archipelagoWorld(), political: realms.political },
		polities: realms.polities,
		points: archipelagoSettlements(),
		routes: [...archipelagoRoutes(), archipelagoNamedRoad()],
		entities: [...archipelagoRivers(), ...archipelagoAreas()],
		names: { ...archipelagoNames(), ...archipelagoLineNames(), ...archipelagoAreaNames() },
		labels,
		faces,
		...more,
	};
}

/** The archipelago crowded with villages, each named. */
function crowded(seed: number, labels: LabelOverrides = {}): DeriveInput {
	const villages = crowd(45, seed);
	const base = named(labels);
	return {
		...base,
		points: [...(base.points ?? []), ...villages],
		names: {
			...base.names,
			...Object.fromEntries(
				villages.map(({ id }, k) => [id, `${CROWD_NAMES[k % CROWD_NAMES.length]}${k}`]),
			),
		},
	};
}

/** Caches that keep what the terrain kept, with every name set afresh. */
function namesAfresh(caches: EngineCaches): EngineCaches {
	return {
		...caches,
		labels: new LabelCache(),
		lineLabels: new LineLabelCache(),
		leadingAreaLabels: new AreaLabelCache(),
		areaLabels: new AreaLabelCache(),
		overviewLabels: new AreaLabelCache(),
	};
}

/** A name's first label in a scene. */
function labelOf(scene: Scene, id: string): LabelItem | undefined {
	return scene.labels?.find((label) => label.id === `label/${id}`);
}

/** The smallest box round some boxes. */
function round(boxes: readonly Bounds[]): Bounds {
	return {
		minX: Math.min(...boxes.map(({ minX }) => minX)),
		minY: Math.min(...boxes.map(({ minY }) => minY)),
		maxX: Math.max(...boxes.map(({ maxX }) => maxX)),
		maxY: Math.max(...boxes.map(({ maxY }) => maxY)),
	};
}

/** The middle of what a label's glyphs cover on the page. */
function middleOf(label: LabelItem, liftPerM: number): { x: number; y: number } {
	const box = round(inkBoxes(label, faces, liftPerM));
	return { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
}

describe('labels told by the world', () => {
	it('sets no hidden name, and bars no other with it: as if it had none', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const shown = deriveMap(named(), caches).scene;
		expect(labelOf(shown, HOLT)).toBeDefined();
		const hidden = deriveMap(named({ [HOLT]: { hidden: true }, [ESK]: { hidden: true } }), caches);
		const { [HOLT]: _holt, [ESK]: _esk, ...rest } = named().names ?? {};
		const unnamed = deriveMap(named({}, { names: rest }), namesAfresh(caches));
		expect(labelOf(hidden.scene, HOLT)).toBeUndefined();
		expect(labelOf(hidden.scene, ESK)).toBeUndefined();
		expect(hidden.scene.labels).toEqual(unnamed.scene.labels);
		// The settlement itself is where it was.
		expect(hidden.scene.marks).toEqual(shown.marks);
	});

	it('shows a sea’s and the realms’ names alone in the overview, but for those hidden', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const shown = (labels: LabelOverrides) =>
			deriveMap(named(labels), caches).scene.overview?.map(({ provenance }) => provenance[0]);
		expect(shown({})?.sort()).toEqual([WENDS, 'realm_0', 'realm_1', 'realm_2'].sort());
		const hidden = { hidden: true } as const;
		expect(shown({ [WENDS]: hidden })).not.toContain(WENDS);
		expect(
			shown({ [WENDS]: hidden, realm_0: hidden, realm_1: hidden, realm_2: hidden }),
		).toBeUndefined();
	});

	it('sets a name larger or smaller by its own share, of a settlement, a river and an area', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const before = deriveMap(named(), caches).scene;
		const LARGER = 1.5;
		const SMALLER = 0.8;
		const after = deriveMap(
			named({
				[CALDMOOR]: { sizeScale: LARGER },
				[ESK]: { sizeScale: SMALLER },
				realm_1: { sizeScale: LARGER },
			}),
			caches,
		).scene;
		const em = (scene: Scene, id: string) => labelOf(scene, id)?.emM ?? Number.NaN;
		expect(em(after, CALDMOOR)).toBeCloseTo(em(before, CALDMOOR) * LARGER);
		expect(em(after, ESK)).toBeLessThan(em(before, ESK));
		expect(em(after, 'realm_1')).toBeGreaterThan(em(before, 'realm_1'));
		// A share of one is the style's own size.
		const again = deriveMap(named({ [CALDMOOR]: { sizeScale: 1 } }), caches).scene;
		expect(again.labels).toEqual(before.labels);
	});

	it('stands a settlement’s name in the place round its mark it was put in, whatever stood there, and every other name keeps clear of it', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const before = deriveMap(named(), caches).scene;
		const { liftPerM } = before.terrain;
		for (let place = 0; place < PLACES_ROUND_A_MARK; place++) {
			const input = named({ [HOLT]: { held: { place } } });
			const { scene } = deriveMap(input, caches);
			const holt = labelOf(scene, HOLT);
			const asked = nameHeldAt(input, caches, {
				...middleOf(holt as LabelItem, liftPerM),
				id: HOLT,
			});
			expect(asked?.held).toEqual({ place });
			expect(asked?.labels).toEqual([holt]);
			const own = inkBoxes(holt as LabelItem, faces, liftPerM);
			for (const other of scene.labels ?? []) {
				if (other === holt) continue;
				for (const glyph of inkBoxes(other, faces, liftPerM)) {
					expect(own.some((box) => boxesMeet(box, glyph))).toBe(false);
				}
			}
		}
	});

	it('stands a name taken off its places with its middle as far from its mark as it was put', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const offsetMm = { x: 4.5, y: -3.25 };
		const { scene } = deriveMap(named({ [HOLT]: { held: { offsetMm } } }), caches);
		const holt = labelOf(scene, HOLT);
		const mark = scene.marks?.find(({ provenance }) => provenance[0] === HOLT);
		if (!holt || !mark) throw new Error('Holt has no name or no mark');
		const drawnY = mark.y - mark.heightM * scene.terrain.liftPerM;
		const middle = {
			x: holt.x + (holt.bounds.minX + holt.bounds.maxX) / 2,
			y: drawnY + (holt.bounds.minY + holt.bounds.maxY) / 2,
		};
		expect((middle.x - mark.x) / MM).toBeCloseTo(offsetMm.x, 6);
		expect((middle.y - drawnY) / MM).toBeCloseTo(offsetMm.y, 6);
	});

	it('answers a name taken in hand with the very labels letting it go there sets: a settlement’s, free or in a place, a river’s and a road’s', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const input = named();
		const before = deriveMap(input, caches).scene;
		const { liftPerM } = before.terrain;
		const at = (id: string, dxMm: number, dyMm: number) => {
			const middle = middleOf(labelOf(before, id) as LabelItem, liftPerM);
			return { id, x: middle.x + dxMm * MM, y: middle.y + dyMm * MM };
		};
		const takes = [
			{ ...at(HOLT, -12, 0) },
			{ ...at(HOLT, 3.33, 7.77), free: true },
			at(ESK, 25, 10),
			at(ROAD, -9, 2),
		];
		for (const taken of takes) {
			deriveMap(input, caches);
			const asked = nameHeldAt(input, caches, taken);
			if (!asked) throw new Error(`no answer for ${taken.id}`);
			const { scene } = deriveMap(named({ [taken.id]: { held: asked.held } }), caches);
			const set = scene.labels?.filter((label) => label.id === `label/${taken.id}`);
			expect(set).toEqual(asked.labels);
		}
	});

	it('sets a river’s name put on its line at the point of its line nearest where it was put', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const input = named();
		const { scene } = deriveMap(input, caches);
		const { liftPerM } = scene.terrain;
		const esk = labelOf(scene, ESK) as LabelItem;
		const from = middleOf(esk, liftPerM);
		const SLIDE_MM = 20;
		const middles = [-SLIDE_MM, SLIDE_MM].map((slideMm) => {
			deriveMap(input, caches);
			const asked = nameHeldAt(input, caches, { id: ESK, x: from.x, y: from.y + slideMm * MM });
			if (!asked || !('at' in asked.held)) throw new Error('the river’s name was not put on it');
			const set = labelOf(deriveMap(named({ [ESK]: { held: asked.held } }), caches).scene, ESK);
			return middleOf(set as LabelItem, liftPerM);
		});
		// Put up its course and down it, it stands up its course and down it.
		const [up, down] = middles;
		expect((up?.y ?? 0) < (down?.y ?? 0)).toBe(true);
	});

	it('gives what setting every name afresh gives, through any run of changes to labels', {
		timeout: SEVERAL_DERIVES_MS * 4,
	}, () => {
		const ids = [CALDMOOR, HOLT, 'settled_4', ESK, 'n_tarrow', ROAD, 'n_fells', 'realm_1', WENDS];
		const settlements = [CALDMOOR, HOLT, 'settled_4'];
		const lines = [ESK, 'n_tarrow', ROAD];
		const change = fc.oneof(
			fc.record({ id: fc.constantFrom(...ids), hidden: fc.boolean() }),
			fc.record({ id: fc.constantFrom(...ids), sizeScale: fc.constantFrom(0.7, 1, 1.3, 2) }),
			fc.record({
				id: fc.constantFrom(...settlements),
				place: fc.option(fc.integer({ min: 0, max: PLACES_ROUND_A_MARK - 1 }), { nil: null }),
			}),
			fc.record({
				id: fc.constantFrom(...settlements),
				offset: fc.tuple(fc.integer({ min: -60, max: 60 }), fc.integer({ min: -60, max: 60 })),
			}),
			fc.record({
				id: fc.constantFrom(...lines),
				at: fc.tuple(fc.integer({ min: -1_200, max: 100 }), fc.integer({ min: -500, max: 200 })),
			}),
		);
		const caches = createCaches();
		deriveMap(named(), caches);
		fc.assert(
			fc.property(fc.array(change, { minLength: 1, maxLength: 6 }), (changes) => {
				const labels: Record<string, NonNullable<LabelOverrides[string]>> = {};
				for (const one of changes) {
					const was = labels[one.id] ?? {};
					if ('hidden' in one) {
						const { hidden: _, ...kept } = was;
						labels[one.id] = one.hidden ? { ...kept, hidden: true } : kept;
					} else if ('sizeScale' in one) {
						labels[one.id] = { ...was, sizeScale: one.sizeScale };
					} else if ('place' in one) {
						const { held: _, ...kept } = was;
						labels[one.id] = one.place === null ? kept : { ...kept, held: { place: one.place } };
					} else if ('offset' in one) {
						const [x, y] = one.offset;
						labels[one.id] = { ...was, held: { offsetMm: { x: x / 4, y: y / 4 } } };
					} else {
						const [xKm, yKm] = one.at;
						labels[one.id] = { ...was, held: { at: { x: xKm * 1_000, y: yKm * 1_000 } } };
					}
					const input = named({ ...labels });
					const kept = deriveMap(input, caches).scene;
					const fresh = deriveMap(input, namesAfresh(caches)).scene;
					expect(kept.labels).toEqual(fresh.labels);
					expect(kept.overview).toEqual(fresh.overview);
				}
			}),
			{ numRuns: 12, seed: 5 },
		);
	});

	it('moves no name far from one nudged by hand into another place round its mark', {
		timeout: SEVERAL_DERIVES_MS * 4,
	}, () => {
		for (const seed of [3, 8]) {
			const caches = createCaches();
			const before = deriveMap(crowded(seed), caches).scene;
			const { liftPerM } = before.terrain;
			const labelsBefore = new Map((before.labels ?? []).map((label) => [label.id, label]));
			const nudged = (before.labels ?? []).filter(({ provenance }) =>
				provenance[0]?.startsWith('v_'),
			);
			expect(nudged.length).toBeGreaterThan(30);
			for (const label of nudged) {
				const id = label.provenance[0] ?? '';
				const place = (id.length * 3) % PLACES_ROUND_A_MARK;
				const after = deriveMap(crowded(seed, { [id]: { held: { place } } }), caches).scene;
				const labelsAfter = new Map((after.labels ?? []).map((each) => [each.id, each]));
				const from = round(inkBoxes(label, faces, liftPerM));
				const now = labelsAfter.get(label.id);
				const to = now ? round(inkBoxes(now, faces, liftPerM)) : from;
				for (const other of new Set([...labelsBefore.keys(), ...labelsAfter.keys()])) {
					if (other === label.id) continue;
					const was = labelsBefore.get(other);
					const is = labelsAfter.get(other);
					if (was?.key === is?.key) continue;
					for (const moved of [was, is]) {
						if (!moved) continue;
						const box = round(inkBoxes(moved, faces, liftPerM));
						const gapMm = Math.min(boxGap(box, from), boxGap(box, to)) / MM;
						expect(gapMm, `${other} moved for ${id}`).toBeLessThanOrEqual(NUDGE_REACH_MM);
					}
				}
				deriveMap(crowded(seed), caches);
			}
		}
	});

	it('reaches a sea’s name as far as it was set to, within what a reach set by hand may be', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const seeds = named().entities ?? [];
		const wends = seeds.find(({ id }) => id === WENDS);
		if (!wends) throw new Error('the archipelago names no sea');
		const reachOf = (reachM: number | undefined) => {
			const entities = seeds.map((seed) =>
				seed.id === WENDS && reachM !== undefined ? { ...seed, reachM } : seed,
			);
			const { scene } = deriveMap(named({}, { entities }), caches);
			const pointing = { reachM: 0, stepM: MM, only: 'water-body' as const };
			const [found] = thingsAt(caches.places, wends.x, wends.y, pointing);
			return { radiusM: found?.reach?.radiusM, label: labelOf(scene, WENDS) };
		};
		const own = reachOf(undefined);
		const WIDE_M = 1_200_000;
		expect(reachOf(WIDE_M).radiusM).toBe(WIDE_M);
		expect(reachOf(WIDE_M).label).not.toEqual(own.label);
		expect(reachOf(1).radiusM).toBe(PLACES.seaReachLeastMm * MM);
		expect(reachOf(Number.MAX_SAFE_INTEGER).radiusM).toBe(PLACES.seaReachHeldMostMm * MM);
		expect(own.radiusM).toBeLessThanOrEqual(PLACES.seaReachMostMm * MM);
		// Pointed at anywhere in its reach, the sea shows the round its name reaches over.
		const pointing = { reachM: 0, stepM: MM, only: 'water-body' as const };
		reachOf(WIDE_M);
		const [elsewhere] = thingsAt(caches.places, wends.x + WIDE_M / 2, wends.y, pointing);
		expect(elsewhere).toMatchObject({ entityId: WENDS, reach: { x: wends.x, y: wends.y } });
	});
});
