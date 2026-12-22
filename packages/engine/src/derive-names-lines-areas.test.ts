import { inkStyle } from '@map/packs';
import { type Bounds, GLYPH_STRIDE, type LabelItem } from '@map/scene';
import { type FaceId, faceIdOf } from '@map/text';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import { areaClassOf } from './area-labels';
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
} from './fixtures';
import { areaOp, input, view } from './test-derive';
import { circle, op } from './test-fixtures';
import { inkBoxes } from './test-labels';

const METERS_PER_KM = 1_000;
/** A sea lane's stroke across the open water east of the archipelago's continent, and its reach. */
const LANE_KM = [760, -130, 1_250, 60, 1_900, 160];
const LANE_CORRIDOR_KM = 150;
/** A name along a line is set within this far of it on paper: beside it, not somewhere else. */
const NAME_BESIDE_LANE_MM = 3;

describe('deriveMap with names set on the map', () => {
	const SEVERAL_DERIVES_MS = 60_000;
	const world = archipelagoWorld();
	const settled = archipelagoSettlements();
	const names = archipelagoNames();

	const RIVERS = archipelagoRivers();
	const lineNames = archipelagoLineNames();
	const namedRoutes = () => [...archipelagoRoutes(), archipelagoNamedRoad()];

	it('sets each river’s name along its course and a named road’s along its way, clear of the names beside marks', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const { scene } = deriveMap({
			...input(world),
			points: settled,
			routes: namedRoutes(),
			entities: RIVERS,
			names: { ...names, ...lineNames },
			faces,
		});
		const labels = scene.labels ?? [];
		const byId = (id: string) => labels.find(({ provenance }) => provenance[0] === id);
		const rivers = inkStyle.labels.lines.watercourse;
		const roads = inkStyle.labels.lines.road;
		for (const id of ['n_esk', 'n_tarrow']) {
			expect(byId(id)).toMatchObject({
				face: faceIdOf('sans', rivers?.face ?? 'regular'),
				color: rivers?.color,
				text: lineNames[id],
			});
		}
		expect(byId('e_long')).toMatchObject({
			face: faceIdOf('sans', roads?.face ?? 'regular'),
			color: roads?.color,
			text: 'The Long Road',
		});
		// Names beside marks come first, and no name along a line stands within their spacing.
		const spacing = inkStyle.labels.spacingMm * view.metersPerMm;
		const onPage = ({ x, y, heightM, bounds }: (typeof labels)[number]) => {
			const drawnY = y - heightM * scene.terrain.liftPerM;
			return {
				minX: x + bounds.minX,
				minY: drawnY + bounds.minY,
				maxX: x + bounds.maxX,
				maxY: drawnY + bounds.maxY,
			};
		};
		const beside = labels.filter(({ provenance }) => names[provenance[0] ?? ''] !== undefined);
		const along = labels.filter(({ provenance }) => names[provenance[0] ?? ''] === undefined);
		expect(along.length).toBeGreaterThanOrEqual(3);
		const apart = (a: Bounds, b: Bounds) =>
			a.maxX + spacing <= b.minX ||
			b.maxX + spacing <= a.minX ||
			a.maxY + spacing <= b.minY ||
			b.maxY + spacing <= a.minY;
		for (const line of along) {
			// A name along a line keeps each of its glyphs clear, its box round them all may not be.
			for (const glyph of inkBoxes(line, faces, scene.terrain.liftPerM)) {
				for (const point of beside) expect(apart(glyph, onPage(point))).toBe(true);
			}
		}
	});

	// Regression: a sea lane has no line over land, which was the only line a route's name was set by.
	it('sets a sea lane’s name along it over the water, in the water’s face and ink', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const lane = {
			id: 'r_lane',
			classId: 'sea-lane',
			path: Float64Array.from(LANE_KM.map((km) => km * METERS_PER_KM)),
			corridorM: LANE_CORRIDOR_KM * METERS_PER_KM,
			entityId: 'e_passage',
		};
		const { scene } = deriveMap({
			...input(world),
			routes: [lane],
			names: { e_passage: 'The Amber Passage' },
			faces,
		});
		const lanes = inkStyle.labels.lines['sea-lane'];
		const label = scene.labels?.find(({ provenance }) => provenance[0] === 'e_passage');
		expect(label).toMatchObject({
			face: faceIdOf('sans', lanes?.face ?? 'regular'),
			color: lanes?.color,
			text: 'The Amber Passage',
		});
		const drawn = scene.lines?.find(({ provenance }) => provenance[0] === 'r_lane');
		const along = drawn?.runs.flatMap(({ points }) => Array.from(points)) ?? [];
		const nearest = Math.min(
			...Array.from({ length: along.length / 2 }, (_, k) =>
				Math.hypot(
					(along[k * 2] ?? 0) - (label?.x ?? 0),
					(along[k * 2 + 1] ?? 0) - (label?.y ?? 0),
				),
			),
		);
		expect(nearest).toBeLessThan(NAME_BESIDE_LANE_MM * view.metersPerMm);
	});

	it('sets every name in the world’s typeface, and the same from what it kept as from nothing as the typeface changes', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const caches = createCaches();
		const named = {
			...input(world),
			points: settled,
			routes: namedRoutes(),
			entities: RIVERS,
			names: { ...names, ...lineNames },
			faces,
		};
		const sans = deriveMap(named, caches).scene.labels ?? [];
		expect(sans.every(({ face }) => face.startsWith('kiln-sans-'))).toBe(true);
		for (const typeface of ['serif', 'hand', 'sans'] as const) {
			const kept = deriveMap({ ...named, typeface }, caches).scene.labels ?? [];
			expect(kept).toEqual(deriveMap({ ...named, typeface }).scene.labels);
			expect(kept.length).toBeGreaterThan(0);
			expect(kept.every(({ face }) => face.startsWith(`kiln-${typeface}-`))).toBe(true);
		}
		// Every style of the hand-lettered face is the one face: a capital's name and a river's
		// are set in it alike, told apart by size and color.
		const hand = deriveMap({ ...named, typeface: 'hand' }).scene.labels ?? [];
		expect(new Set(hand.map(({ face }) => faces.get(face as FaceId))).size).toBe(1);
	});

	const AREAS = archipelagoAreas();
	const areaNames = archipelagoAreaNames();

	it('sets the largest areas’ names first, then the names beside marks and along lines, then the rest, none over another', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const { political, polities } = archipelagoRealms();
		const { scene, places } = deriveMap({
			...input({ ...world, political }),
			polities,
			points: settled,
			routes: namedRoutes(),
			entities: [...RIVERS, ...AREAS],
			names: { ...names, ...lineNames, ...areaNames },
			faces,
		});
		const labels = scene.labels ?? [];
		const byId = (id: string) => labels.find(({ provenance }) => provenance[0] === id);
		for (const id of Object.keys(areaNames)) {
			const label = byId(id);
			expect(label, id).toBeDefined();
			const rule = inkStyle.labels.areas;
			const thing = places.find((place) => place.id === id)?.thing;
			const classId = thing && areaClassOf(thing);
			const text = areaNames[id] ?? '';
			expect(label?.text).toBe(classId && rule[classId]?.capitals ? text.toUpperCase() : text);
		}
		// A realm's and a sea's names lead: they read nothing but the marks, so the names set
		// after them leave them as they would stand alone.
		const leading = (scene: typeof labels) =>
			scene.filter(({ provenance }) => {
				const thing = places.find(({ id }) => id === provenance[0])?.thing;
				const classId = thing && areaClassOf(thing);
				return classId !== undefined && inkStyle.labels.areas[classId]?.leads === true;
			});
		const alone = deriveMap({
			...input({ ...world, political }),
			polities,
			points: settled,
			routes: namedRoutes(),
			entities: AREAS,
			names: areaNames,
			faces,
		});
		expect(leading(labels).length).toBeGreaterThan(0);
		expect(leading(labels)).toEqual(leading(alone.scene.labels ?? []));
		// No glyph of a name across an area meets a glyph of any other name.
		const liftPerM = scene.terrain.liftPerM;
		const glyphBoxes = (label: LabelItem) => {
			const face = faces.get(label.face as FaceId);
			if (!face) throw new Error('no face');
			const scale = label.emM / face.unitsPerEm;
			const boxes: Bounds[] = [];
			for (let at = 0; at < label.glyphs.length; at += GLYPH_STRIDE) {
				const ink = face.box(label.glyphs[at] ?? 0);
				if (ink.maxX <= ink.minX) continue;
				const ox = label.x + (label.glyphs[at + 1] ?? 0);
				const oy = label.y - label.heightM * liftPerM + (label.glyphs[at + 2] ?? 0);
				const ux = label.glyphs[at + 3] ?? 1;
				const uy = label.glyphs[at + 4] ?? 0;
				const corners = [
					[ink.minX, ink.minY],
					[ink.maxX, ink.minY],
					[ink.maxX, ink.maxY],
					[ink.minX, ink.maxY],
				].map(([along = 0, up = 0]) => ({
					x: ox + along * scale * ux + up * scale * uy,
					y: oy + along * scale * uy - up * scale * ux,
				}));
				boxes.push({
					minX: Math.min(...corners.map(({ x }) => x)),
					minY: Math.min(...corners.map(({ y }) => y)),
					maxX: Math.max(...corners.map(({ x }) => x)),
					maxY: Math.max(...corners.map(({ y }) => y)),
				});
			}
			return boxes;
		};
		const across = labels.filter(({ provenance }) => areaNames[provenance[0] ?? ''] !== undefined);
		for (const label of across) {
			for (const other of labels) {
				if (other === label) continue;
				for (const a of glyphBoxes(label)) {
					for (const b of glyphBoxes(other)) {
						const meet = a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
						expect(meet, `${label.text} meets ${other.text}`).toBe(false);
					}
				}
			}
		}
	});

	it('sets the same names across areas from what it kept as from nothing, as land, names and realms change', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const caches = createCaches();
		const { political, polities } = archipelagoRealms();
		const named = {
			...input({ ...world, political }),
			polities,
			points: settled,
			routes: namedRoutes(),
			entities: [...RIVERS, ...AREAS],
			faces,
		};
		const all = { ...names, ...lineNames, ...areaNames };
		deriveMap({ ...named, names: all }, caches);
		const steps: DeriveInput[] = [
			{ ...named, names: { ...all, n_fells: 'The Ashen Fells' } },
			{
				...named,
				names: all,
				entities: [
					...RIVERS,
					...AREAS.map((seed) => (seed.id === 'n_wends' ? { ...seed, x: seed.x + 200_000 } : seed)),
				],
			},
			{
				...named,
				...input({
					...world,
					political,
					surface: [...world.surface, op(circle(-700_000, -900_000, 60_000))],
				}),
				names: all,
			},
			{
				...named,
				...input({
					...world,
					political,
					relief: [...world.relief, areaOp(-1_250_000, -380_000, 60_000, 'mountains')],
				}),
				names: all,
			},
		];
		for (const step of steps) {
			const kept = deriveMap(step, caches);
			const fresh = deriveMap(step);
			expect(kept.scene.labels).toEqual(fresh.scene.labels);
		}
	});

	it('sets the same names along lines from what it kept as from nothing, as the land moves a river and names change', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const caches = createCaches();
		const named = {
			...input(world),
			points: settled,
			routes: namedRoutes(),
			entities: RIVERS,
			faces,
		};
		deriveMap({ ...named, names: { ...names, ...lineNames } }, caches);
		const steps: DeriveInput[] = [
			{ ...named, names: { ...names, ...lineNames, n_esk: 'Eskwater' } },
			{ ...named, names: { ...names, ...lineNames, e_long: 'Old Road' } },
			{
				...input({
					...world,
					relief: [...world.relief, areaOp(-1_050_000, -140_000, 80_000, 'mountains')],
				}),
				points: settled,
				routes: namedRoutes(),
				entities: RIVERS,
				faces,
				names: { ...names, ...lineNames },
			},
		];
		for (const step of steps) {
			const kept = deriveMap(step, caches);
			const fresh = deriveMap(step);
			expect(kept.scene.labels).toEqual(fresh.scene.labels);
		}
	});
});
