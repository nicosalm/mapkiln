import { fantasyPack, inkStyle, routeGenerator } from '@map/packs';
import { groundSource, type LineItem, runOnPage, seenGroundY } from '@map/scene';
import { describe, expect, it } from 'vitest';
import type { AreaOp } from './areas';
import { BRIDGES } from './bridges';
import { createCaches, type DeriveInput, deriveMap } from './derive';
import {
	archipelagoRoutes,
	archipelagoSettlements,
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
} from './fixtures';
import { ROUTE_ITEMS, type RouteEnd, type RouteFeature } from './route-items';
import { inputDigest } from './scene-snapshot';
import { areaOp } from './test-derive';
import { circle, op } from './test-fixtures';

const SEVERAL_DERIVES_MS = 120_000;
const view = { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM };
const world = archipelagoWorld();
const settled = archipelagoSettlements();
const routes = archipelagoRoutes();
const input: DeriveInput = {
	layers: world,
	points: settled,
	routes,
	frame: FIXTURE_FRAME,
	view,
	style: inkStyle,
	content: fantasyPack,
};
/**
 * The fixture's routes by what each is: its roads, the road over the range, its trail, and the
 * trail that joins the road to the town.
 */
const [toCity, toTown, overRange, toLandmark, toRoad] = routes as [
	RouteFeature,
	RouteFeature,
	RouteFeature,
	RouteFeature,
	RouteFeature,
];

/** What a length summed from a way's stretches may differ by from one worked out at once. */
const ROUNDING_M = 1e-6;

const lineOf = (lines: readonly LineItem[] | undefined, id: string) =>
	(lines ?? []).find((line) => line.id === id);
/** Every point a line is drawn through, with the height of its ground. */
const drawnOf = (line: LineItem | undefined) =>
	(line?.runs ?? []).flatMap(({ points, heightsM }) =>
		Array.from(heightsM, (heightM, k) => ({
			x: points[k * 2] ?? 0,
			y: points[k * 2 + 1] ?? 0,
			heightM,
		})),
	);

describe('the routes of a derived world', () => {
	const caches = createCaches();
	const { scene, places } = deriveMap(input, caches);
	const source = groundSource(scene.items, scene.sea, scene.climate);
	const lift = scene.terrain.liftPerM;
	const standing = (end: RouteEnd) => {
		const place = places.find((each) => 'point' in end && each.id === end.point);
		if (!place) throw new Error(`${JSON.stringify(end)} stands nowhere`);
		return { x: place.x, y: place.y };
	};
	const wayOf = ({ id }: RouteFeature) => {
		const way = caches.routes.kept.get(id)?.way;
		if (!way) throw new Error(`${id} has no way`);
		return Array.from({ length: way.points.length / 2 }, (_, k) => ({
			x: way.points[k * 2] ?? 0,
			y: way.points[k * 2 + 1] ?? 0,
		}));
	};

	it('draws each as a line of its own, from where the thing it was drawn from stands to where the other does', () => {
		for (const route of routes) {
			const line = lineOf(scene.lines, `route/${route.id}`);
			expect(line?.provenance).toEqual([route.id]);
			expect(line?.runs.length).toBeGreaterThan(0);
			const way = wayOf(route);
			if (route.from && 'point' in route.from) expect(way[0]).toEqual(standing(route.from));
			if (route.to && 'point' in route.to) expect(way.at(-1)).toEqual(standing(route.to));
		}
		// One drawn out to open country ends where its stroke does.
		expect(wayOf(overRange).at(-1)).toEqual({
			x: overRange.path.at(-2),
			y: overRange.path.at(-1),
		});
	});

	it('threads the pass: the road over the range keeps far below the ground its stroke crosses', () => {
		const [ax = 0, ay = 0, bx = 0, by = 0] = overRange.path;
		const SAMPLES = 400;
		const straight = Math.max(
			...Array.from({ length: SAMPLES + 1 }, (_, k) =>
				source.heightAt(ax + ((bx - ax) * k) / SAMPLES, ay + ((by - ay) * k) / SAMPLES),
			),
		);
		const taken = Math.max(...wayOf(overRange).map(({ x, y }) => source.heightAt(x, y)));
		// The stroke runs over the range's high ground; the road goes through it less than half as high.
		const HIGH_GROUND_M = 2_500;
		expect(straight).toBeGreaterThan(HIGH_GROUND_M);
		expect(taken).toBeLessThan(straight / 2);
	});

	it('bridges every watercourse a road crosses but a brook, and none at its very end', () => {
		const { clearMm } = inkStyle.bridge;
		const bridges = (scene.marks ?? []).filter(({ id }) => id.startsWith('bridge/'));
		expect(bridges.length).toBeGreaterThan(0);
		let passedOver = 0;
		for (const route of routes) {
			const own = bridges.filter(({ provenance }) => provenance[0] === route.id);
			const kept = caches.routes.kept.get(route.id);
			const wanted = (kept?.way?.crossings ?? []).flatMap((crossing, index) => {
				const fromEndM = Math.min(crossing.alongM, (kept?.lengthM ?? 0) - crossing.alongM);
				const needsOne =
					crossing.widthM >= routeGenerator.brookMm * FIXTURE_METERS_PER_MM &&
					fromEndM >= clearMm * FIXTURE_METERS_PER_MM;
				if (!needsOne) passedOver += 1;
				return needsOne ? [{ id: `bridge/${route.id}/${index}`, crossing }] : [];
			});
			expect(own.map(({ id }) => id)).toEqual(wanted.map(({ id }) => id));
			own.forEach((bridge, k) => {
				expect(bridge.x).toBeCloseTo(wanted[k]?.crossing.x ?? Number.NaN, 3);
				expect(bridge.y).toBeCloseTo(wanted[k]?.crossing.y ?? Number.NaN, 3);
			});
		}
		// The road over the range begins at a stream and crosses a brook: it needs no bridge.
		expect(passedOver).toBeGreaterThan(0);
		// A bridge lies under the mark of a settlement: bridges come first among the marks.
		const marks = scene.marks ?? [];
		const firstPoint = marks.findIndex(({ id }) => id.startsWith('point/'));
		expect(marks.slice(0, firstPoint).every(({ id }) => id.startsWith('bridge/'))).toBe(true);
		expect(marks.slice(firstPoint).every(({ id }) => id.startsWith('point/'))).toBe(true);
	});

	it('tells the stretch that runs over the lake apart, as a line of its own in its own dashes', () => {
		const overland = lineOf(scene.lines, `route/${toCity.id}`);
		const afloat = lineOf(scene.lines, `route/${toCity.id}/afloat`);
		expect(afloat?.provenance).toEqual([toCity.id]);
		for (const { x, y } of drawnOf(afloat).slice(1, -1))
			expect(source.inlandAt(x, y)).toBeLessThan(0);
		expect(afloat?.look.dashM).not.toEqual(overland?.look.dashM);
		// A road that keeps to the land has no such line.
		expect(lineOf(scene.lines, `route/${toTown.id}/afloat`)).toBeUndefined();
	});

	it('runs over the water it crosses, never down into the bed, and meets the ground at both its ends', () => {
		let over = 0;
		for (const route of routes) {
			const kept = caches.routes.kept.get(route.id);
			const drawn = drawnOf(lineOf(scene.lines, `route/${route.id}`));
			for (const at of kept?.way?.crossings ?? []) {
				const fromEndM = Math.min(at.alongM, (kept?.lengthM ?? 0) - at.alongM);
				if (fromEndM < BRIDGES.gradeMm * FIXTURE_METERS_PER_MM) continue;
				const [nearest] = drawn
					.map((point) => ({ ...point, awayM: Math.hypot(point.x - at.x, point.y - at.y) }))
					.sort((a, b) => a.awayM - b.awayM);
				if (!nearest || nearest.awayM > 3_000) continue;
				over += 1;
				expect(nearest.heightM).toBeGreaterThan(source.heightAt(nearest.x, nearest.y));
			}
			const [first] = drawn;
			if (!first) continue;
			expect(first.heightM).toBeCloseTo(source.heightAt(first.x, first.y), 0);
		}
		expect(over).toBeGreaterThan(0);
	});

	describe('drawn with too narrow a band to go round a peak', () => {
		const behind = { ...overRange, id: 'behind', corridorM: 12_000 };
		const own = createCaches();
		const { scene: peaked } = deriveMap({ ...input, routes: [behind] }, own);
		const line = lineOf(peaked.lines, 'route/behind');

		it('are listed where they are in sight and no more: nearer ground hides the rest', () => {
			const within = source.cellM / 4;
			const way = own.routes.kept.get('behind')?.way;
			/** Whether nearer ground is drawn over the ground at a point. */
			const covered = (x: number, y: number) =>
				seenGroundY(source, x, y - source.heightAt(x, y) * lift, lift) - y > within;
			// Drawn only where its ground is in sight, but through a break too short to read as one.
			for (const run of line?.runs ?? []) {
				let coveredM = 0;
				const drawn = drawnOf({ runs: [run] } as unknown as LineItem);
				drawn.forEach(({ x, y }, k) => {
					const before = drawn[k - 1];
					const stepM = before ? Math.hypot(x - before.x, y - before.y) : 0;
					coveredM = covered(x, y) ? coveredM + stepM : 0;
					expect(coveredM).toBeLessThan(ROUTE_ITEMS.leastHiddenMm * FIXTURE_METERS_PER_MM);
				});
			}
			const points = way?.points ?? new Float64Array();
			let hidden = 0;
			for (let k = 0; k + 1 < points.length; k += 2) {
				const [x = 0, y = 0] = points.subarray(k, k + 2);
				if (covered(x, y)) hidden += 1;
			}
			expect(hidden).toBeGreaterThan(0);
			expect(line?.runs.length).toBeGreaterThan(1);
		});

		// Regression: a road that went behind the ground for a single point of its way was drawn as two,
		// the ends of both showing in the middle of it.
		it('are broken only where they are hidden for longer than a break takes to read as one', () => {
			const leastM = ROUTE_ITEMS.leastHiddenMm * FIXTURE_METERS_PER_MM;
			let gaps = 0;
			for (let k = -6; k <= 6; k++) {
				const [ax = 0, ay = 0, bx = 0, by = 0] = overRange.path;
				const shifted = Float64Array.from([ax, ay, bx + k * 15_000, by]);
				const caches = createCaches();
				const { scene: drawn } = deriveMap(
					{ ...input, routes: [{ ...behind, path: shifted }] },
					caches,
				);
				const runs = lineOf(drawn.lines, 'route/behind')?.runs ?? [];
				runs.slice(1).forEach((run, r) => {
					const before = drawnOf({ runs: [runs[r]] } as unknown as LineItem);
					const ranM = before.reduce((sum, at, i) => {
						const last = before[i - 1];
						if (!last) return sum;
						const rise = (last.heightM - at.heightM) * lift;
						return sum + Math.hypot(at.x - last.x, at.y - last.y + rise);
					}, 0);
					gaps += 1;
					// Each edge of a break is cut a little into the stretch that is hidden.
					expect(run.fromM - ((runs[r]?.fromM ?? 0) + ranM)).toBeGreaterThan(leastM / 2);
				});
			}
			expect(gaps).toBeGreaterThan(0);
		});

		it('keep each stretch’s dashes in step with the line before it', () => {
			const [first, second] = line?.runs ?? [];
			expect(first?.fromM).toBe(0);
			// The second stretch begins as far along as the first ran, and what is hidden between.
			const ran = drawnOf({ runs: first ? [first] : [] } as unknown as LineItem).reduce(
				(sum, at, k, all) => {
					const before = all[k - 1];
					if (!before) return sum;
					const rise = (before.heightM - at.heightM) * lift;
					return sum + Math.hypot(at.x - before.x, at.y - before.y + rise);
				},
				0,
			);
			expect(second?.fromM).toBeGreaterThan(ran);
		});
	});

	// Regression: every stretch used to get round, rimmed ends, so a road that passed behind a hill
	// looked as if it stopped there.
	describe('behind a plateau', () => {
		const RADIUS_M = 60_000;
		/** North of the plateau. At this tilt the plateau's top is drawn over the road here. */
		const BEHIND_Y = -95_000;
		const TILT_MM_PER_KM = 6;
		const past: RouteFeature = {
			id: 'past',
			classId: 'road',
			path: Float64Array.from([-3 * RADIUS_M, BEHIND_Y, 3 * RADIUS_M, BEHIND_Y]),
			corridorM: 4_000,
		};
		const sceneWith = (relief: AreaOp[]) =>
			deriveMap({
				...input,
				layers: { surface: [op(circle(0, 0, 600_000))], relief, cover: [], political: [] },
				points: [],
				routes: [past],
				style: {
					...inkStyle,
					terrain: { ...inkStyle.terrain, liftMmPerKm: TILT_MM_PER_KM },
				},
			}).scene;
		// A corridor of 0 keeps the plateau's edge exactly as painted.
		const hidden = sceneWith([{ ...areaOp(0, 0, RADIUS_M, 'plateau'), corridorM: 0 }]);
		const line = lineOf(hidden.lines, 'route/past');
		const [west, east] = line?.runs ?? [];

		it('is marked as hidden at the plateau, and not at its own two ends', () => {
			expect(line?.runs).toHaveLength(2);
			expect(west?.hidden?.start).toBeUndefined();
			expect(west?.hidden?.end).toBeDefined();
			expect(east?.hidden?.start).toBeDefined();
			expect(east?.hidden?.end).toBeUndefined();
		});

		it('is cut along the outline of the plateau', () => {
			// The outline rises toward the plateau's middle. From the west, the road's right side is the
			// lower one on the page, and it is hidden first. The east cut is measured looking west, so
			// its right side is the upper one, and it is hidden last.
			expect(west?.hidden?.end ?? 0).toBeLessThan(0);
			expect(east?.hidden?.start ?? 0).toBeGreaterThan(0);
			const ground = groundSource(hidden.items, hidden.sea, hidden.climate);
			const lift = hidden.terrain.liftPerM;
			const { widthM = 0, rim } = line?.look ?? {};
			const halfM = widthM / 2 + (rim?.widthM ?? 0);
			const page = runOnPage(west as NonNullable<typeof west>, lift);
			const [fromX = 0, fromY = 0, x = 0, y = 0] = page.subarray(-4);
			const length = Math.hypot(x - fromX, y - fromY);
			const [alongX, alongY] = [(x - fromX) / length, (y - fromY) / length];
			/** How much nearer the ground drawn at this offset from the cut is than the road's own ground. */
			const nearerBy = (onM: number, rightM: number) => {
				const pageX = x + alongX * onM - alongY * rightM;
				const pageY = y + alongY * onM + alongX * rightM;
				return seenGroundY(ground, pageX, pageY, lift) - (BEHIND_Y + pageY - y);
			};
			const slant = west?.hidden?.end ?? 0;
			const clearM = ground.cellM;
			for (const rightM of [-halfM, 0, halfM]) {
				expect(nearerBy(slant * rightM - clearM, rightM)).toBeLessThan(RADIUS_M / 4);
				expect(nearerBy(slant * rightM + clearM, rightM)).toBeGreaterThan(RADIUS_M / 4);
			}
		});

		it('gives the line a different key when the plateau is gone, so it is drawn again', () => {
			const whole = lineOf(sceneWith([]).lines, 'route/past');
			expect(whole?.runs).toHaveLength(1);
			expect(whole?.runs[0]?.hidden).toBeUndefined();
			expect(whole?.key).not.toBe(line?.key);
		});
	});

	it('changes nothing of the surface, of where settlements stand, or of what marks them', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const bare = deriveMap({ ...input, routes: [] }, caches);
		expect(bare.scene.lines).toBeUndefined();
		scene.items.forEach((item, k) => {
			expect(item).toBe(bare.scene.items[k]);
		});
		expect(bare.places).toEqual(places);
		expect(bare.scene.marks).toEqual(scene.marks?.filter(({ id }) => id.startsWith('point/')));
	});
});

describe('the routes of a world that changes', () => {
	it('are kept while nothing they read changes, and found again when it does, as a fresh derive finds them', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const first = deriveMap(input, caches);
		const found = caches.routes.found;
		expect(found).toBe(routes.length);
		// Derived again, and after land is painted far off: every line is the very line it was.
		const again = deriveMap(input, caches);
		const FAR_EAST: [number, number] = [3_300_000, 1_500_000];
		const farOff = {
			...world,
			surface: [...world.surface, op(circle(...FAR_EAST, 60_000))],
		};
		const afar = deriveMap({ ...input, layers: farOff }, caches);
		expect(caches.routes.found).toBe(found);
		for (const [k, line] of (first.scene.lines ?? []).entries()) {
			expect(again.scene.lines?.[k]).toBe(line);
			expect(afar.scene.lines?.[k]).toBe(line);
		}
		// High ground painted across the road to the town: that road finds another way.
		const [ax = 0, ay = 0, bx = 0, by = 0] = toTown.path;
		const across = {
			...world,
			relief: [
				...world.relief,
				{
					...op(circle((ax + bx) / 2, (ay + by) / 2, 30_000)),
					value: 'mountains',
					corridorM: 20_000,
				},
			],
		};
		const kept = deriveMap({ ...input, layers: across }, caches);
		expect(caches.routes.found).toBeGreaterThan(found);
		const fresh = deriveMap({ ...input, layers: across });
		expect(kept.scene.lines).toEqual(fresh.scene.lines);
		expect(kept.scene.marks).toEqual(fresh.scene.marks);
		expect(lineOf(kept.scene.lines, `route/${toTown.id}`)?.key).not.toBe(
			lineOf(first.scene.lines, `route/${toTown.id}`)?.key,
		);
	});

	it('are kept when the world comes again as a copy of itself, as the engine worker is sent it', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const first = deriveMap(input, caches);
		const found = caches.routes.found;
		const copied = deriveMap(structuredClone(input), caches);
		expect(caches.routes.found).toBe(found);
		for (const [k, line] of (first.scene.lines ?? []).entries()) {
			expect(copied.scene.lines?.[k]).toBe(line);
		}
	});

	it('finds a road again when a bend is dragged, keeps it while its bends stay, and as a fresh derive finds it', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		deriveMap(input, caches);
		const found = caches.routes.found;
		const [ax = 0, ay = 0, bx = 0, by = 0] = toTown.path;
		const bend = Float64Array.from([(ax + bx) / 2, (ay + by) / 2 - 80_000]);
		const bent = {
			...input,
			routes: routes.map((route) => (route === toTown ? { ...route, vias: bend } : route)),
		};
		const kept = deriveMap(bent, caches);
		// The road, and the trail that joins it: that trail's end moves with the road's way.
		const refound = found + 2;
		expect(caches.routes.found).toBe(refound);
		deriveMap({ ...bent }, caches);
		expect(caches.routes.found).toBe(refound);
		const fresh = deriveMap(bent);
		expect(kept.scene.lines).toEqual(fresh.scene.lines);
		const way = caches.routes.kept.get(toTown.id)?.way?.points ?? new Float64Array();
		const passes = Array.from({ length: way.length / 2 }, (_, k) =>
			Math.hypot((way[k * 2] ?? 0) - (bend[0] ?? 0), (way[k * 2 + 1] ?? 0) - (bend[1] ?? 0)),
		);
		expect(Math.min(...passes)).toBeLessThan(10_000);
		expect(inputDigest(bent)).not.toBe(inputDigest(input));
	});

	it('keeps a long road while the ground changes far from its way, inside the box round its stroke', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		// From corner to corner of the continent: the box round its stroke is most of the map.
		const long: RouteFeature = {
			id: 'long',
			classId: 'road',
			path: Float64Array.from([-1_500_000, -700_000, 500_000, 700_000]),
			corridorM: toCity.corridorM,
		};
		const caches = createCaches();
		const crossed = { ...input, routes: [long] };
		const first = deriveMap(crossed, caches);
		const found = caches.routes.found;
		expect(first.routes.map(({ id }) => id)).toEqual(['long']);
		// High ground raised seven hundred kilometers from the road, in the box's north-east corner.
		const FAR: [number, number] = [300_000, -400_000];
		const raised = {
			...crossed,
			layers: {
				...world,
				relief: [
					...world.relief,
					{ ...op(circle(...FAR, 30_000)), value: 'mountains', corridorM: 20_000 },
				],
			},
		};
		const kept = deriveMap(raised, caches);
		expect(kept.scene.items).not.toEqual(first.scene.items);
		expect(caches.routes.found).toBe(found);
		expect(kept.scene.lines).toEqual(first.scene.lines);
		expect(kept.scene.lines).toEqual(deriveMap(raised).scene.lines);
		// A lake dug on the road itself: it is found again.
		const onIt = {
			...crossed,
			layers: { ...world, surface: [...world.surface, op(circle(-500_000, 0, 30_000), 'water')] },
		};
		const again = deriveMap(onIt, caches);
		expect(caches.routes.found).toBe(found + 1);
		expect(again.scene.lines).toEqual(deriveMap(onIt).scene.lines);
	});

	it('go where the settlements they were drawn between go, and from where they were drawn once those are gone', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		deriveMap(input, caches);
		const endOf = (route: RouteFeature) => {
			const points = caches.routes.kept.get(route.id)?.way?.points ?? new Float64Array();
			return { x: points.at(-2), y: points.at(-1) };
		};
		// The town the road ends at is put somewhere else, on nothing: the road ends there.
		const MOVED_BY_M = 30_000;
		const townId = toTown.to && 'point' in toTown.to ? toTown.to.point : undefined;
		const moved = settled.map((feature) =>
			feature.id === townId
				? {
						id: feature.id,
						kind: feature.kind,
						classId: feature.classId,
						x: feature.x,
						y: feature.y + MOVED_BY_M,
					}
				: feature,
		);
		const town = moved.find(({ id }) => id === townId);
		deriveMap({ ...input, points: moved }, caches);
		expect(endOf(toTown)).toEqual({ x: town?.x, y: town?.y });
		// With the town gone the road ends where its stroke did.
		deriveMap({ ...input, points: settled.filter(({ id }) => id !== townId) }, caches);
		expect(endOf(toTown)).toEqual({ x: toTown.path.at(-2), y: toTown.path.at(-1) });
	});

	it('leaves out a route of a class the style has no line for, or the pack no profile', () => {
		const caches = createCaches();
		const unknown = routes.map((route, k) => (k === 0 ? { ...route, classId: 'canal' } : route));
		const { scene } = deriveMap({ ...input, routes: unknown }, caches);
		expect(lineOf(scene.lines, `route/${toCity.id}`)).toBeUndefined();
		expect(lineOf(scene.lines, `route/${toTown.id}`)).toBeDefined();
		const plain = { ...inkStyle, routes: {} };
		expect(deriveMap({ ...input, style: plain }, caches).scene.lines).toBeUndefined();
	});

	it('are derived where a stroke lies beyond the world: no way is searched there, and nothing breaks', () => {
		// The editor keeps every stroke inside the world; a document from elsewhere may not.
		const { maxX, maxY } = FIXTURE_EXTENT;
		const farM = 300_000;
		const beyond = (id: string, x: number, y: number): RouteFeature => ({
			id,
			classId: 'road',
			path: Float64Array.from([x, y, x + farM, y + farM]),
			corridorM: toCity.corridorM,
		});
		const strays = [
			beyond('east', maxX + farM, 0),
			beyond('south', 0, maxY + farM),
			beyond('both', maxX + farM, maxY + farM),
		];
		const derived = deriveMap({ ...input, routes: [...routes, ...strays] }, createCaches());
		// Each runs straight between its ends: there is no ground out there to find a way over.
		const lengths = new Map(derived.routes.map(({ id, lengthM }) => [id, lengthM]));
		for (const { id } of strays) expect(lengths.get(id)).toBeCloseTo(farM * Math.SQRT2, 0);
		expect(derived.routes.map(({ id }) => id)).toEqual([...routes, ...strays].map(({ id }) => id));
	});

	it('are part of what a stored scene was derived from: another stroke, another digest', () => {
		const digest = inputDigest(input);
		expect(inputDigest({ ...input, routes: [...routes] })).toBe(digest);
		const nudged = routes.map((route, k) =>
			k === 0
				? { ...route, path: route.path.map((value, at) => (at === 0 ? value + 10 : value)) }
				: route,
		);
		expect(inputDigest({ ...input, routes: nudged })).not.toBe(digest);
		expect(inputDigest({ ...input, routes: routes.slice(1) })).not.toBe(digest);
		// What an end holds on to is part of it too.
		const joined = routes.map((route, k) =>
			k === 2 ? { ...route, to: { route: toTown.id } } : route,
		);
		expect(inputDigest({ ...input, routes: joined })).not.toBe(digest);
	});

	it('says how long each way is, in the order the routes were given, and nothing of one that has no way', () => {
		const caches = createCaches();
		const unknown = routes.map((route, k) => (k === 1 ? { ...route, classId: 'canal' } : route));
		const derived = deriveMap({ ...input, routes: unknown }, caches);
		expect(derived.routes.map(({ id }) => id)).toEqual([
			toCity.id,
			overRange.id,
			toLandmark.id,
			toRoad.id,
		]);
		for (const { id, lengthM } of derived.routes) {
			const points = caches.routes.kept.get(id)?.way?.points ?? new Float64Array();
			let ran = 0;
			for (let k = 0; k + 3 < points.length; k += 2) {
				ran += Math.hypot(
					(points[k + 2] ?? 0) - (points[k] ?? 0),
					(points[k + 3] ?? 0) - (points[k + 1] ?? 0),
				);
			}
			expect(lengthM).toBeCloseTo(ran, 6);
			// A way is no shorter than the straight line between its ends, give or take the
			// rounding of a sum of its stretches.
			const straight = Math.hypot(
				(points.at(-2) ?? 0) - (points[0] ?? 0),
				(points.at(-1) ?? 0) - (points[1] ?? 0),
			);
			expect(lengthM - straight).toBeGreaterThan(-ROUNDING_M);
		}
		expect(deriveMap({ ...input, routes: [] }, caches).routes).toEqual([]);
	});
});

describe('a route drawn to another route', () => {
	/** How far a point lies from a way: from the nearest point of any stretch of it. */
	const awayFrom = (way: Float64Array, x: number, y: number) => {
		let least = Number.POSITIVE_INFINITY;
		for (let k = 0; k + 3 < way.length; k += 2) {
			const ax = way[k] ?? 0;
			const ay = way[k + 1] ?? 0;
			const alongX = (way[k + 2] ?? 0) - ax;
			const alongY = (way[k + 3] ?? 0) - ay;
			const lengthSquared = alongX * alongX + alongY * alongY;
			const along = lengthSquared > 0 ? ((x - ax) * alongX + (y - ay) * alongY) / lengthSquared : 0;
			const t = Math.min(1, Math.max(0, along));
			least = Math.min(least, Math.hypot(x - ax - alongX * t, y - ay - alongY * t));
		}
		return least;
	};
	/** A stroke's own end, and a way's: each the last point of its line. */
	const lastOf = (line: Float64Array) => ({ x: line.at(-2) ?? 0, y: line.at(-1) ?? 0 });
	const wayOf = (caches: ReturnType<typeof createCaches>, id: string) => {
		const way = caches.routes.kept.get(id)?.way?.points;
		if (!way) throw new Error(`${id} has no way`);
		return way;
	};
	/** The middle of the road to the town, as it was drawn: a branch is drawn to about there. */
	const [ax = 0, ay = 0, bx = 0, by = 0] = toTown.path;
	const MIDDLE = { x: (ax + bx) / 2, y: (ay + by) / 2 };
	const OFF_BY_M = 9_000;
	const village = settled[5];
	const branch: RouteFeature = {
		id: 'routed_branch',
		classId: 'trail',
		path: Float64Array.from([village?.x ?? 0, village?.y ?? 0, MIDDLE.x, MIDDLE.y + OFF_BY_M]),
		corridorM: 60_000,
		from: { point: village?.id ?? '' },
		to: { route: toTown.id },
	};
	/** A way lies on another to within what rounding leaves of a point worked out on it. */
	const ON_THE_WAY_M = 1e-6;

	it('ends on that route’s way, at the point of it nearest where the end was drawn', () => {
		const caches = createCaches();
		const { scene } = deriveMap({ ...input, routes: [...routes, branch] }, caches);
		const trunk = wayOf(caches, toTown.id);
		const end = lastOf(wayOf(caches, branch.id));
		expect(awayFrom(trunk, end.x, end.y)).toBeLessThan(ON_THE_WAY_M);
		const drawn = lastOf(branch.path);
		expect(Math.hypot(end.x - drawn.x, end.y - drawn.y)).toBeCloseTo(
			awayFrom(trunk, drawn.x, drawn.y),
			6,
		);
		// Its line is drawn to that point, and the route it joins is the line it was.
		const line = lineOf(scene.lines, `route/${branch.id}`);
		expect(lastOf(line?.runs.at(-1)?.points ?? new Float64Array())).toEqual(end);
		const alone = deriveMap(input);
		expect(lineOf(scene.lines, `route/${toTown.id}`)).toEqual(
			lineOf(alone.scene.lines, `route/${toTown.id}`),
		);
	});

	it('is found the same whichever of the two was given first', () => {
		const after = deriveMap({ ...input, routes: [...routes, branch] });
		const before = deriveMap({ ...input, routes: [branch, ...routes] });
		for (const id of [branch.id, toTown.id]) {
			expect(lineOf(before.scene.lines, `route/${id}`)).toEqual(
				lineOf(after.scene.lines, `route/${id}`),
			);
		}
		expect(before.routes.map(({ id }) => id)).toEqual([branch.id, ...routes.map(({ id }) => id)]);
	});

	it('stays joined when the route it joins finds another way, as a fresh derive joins it', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const joined = { ...input, routes: [...routes, branch] };
		const first = deriveMap(joined, caches);
		const found = caches.routes.found;
		// Derived again, nothing is found again: the join is where it was.
		expect(deriveMap(joined, caches).scene.lines).toEqual(first.scene.lines);
		expect(caches.routes.found).toBe(found);
		const was = lastOf(wayOf(caches, branch.id));
		// High ground painted across the road: it goes round, and the branch goes to where it runs now.
		const across = {
			...world,
			relief: [
				...world.relief,
				{ ...op(circle(MIDDLE.x, MIDDLE.y, 30_000)), value: 'mountains', corridorM: 20_000 },
			],
		};
		const kept = deriveMap({ ...joined, layers: across }, caches);
		const end = lastOf(wayOf(caches, branch.id));
		expect(end).not.toEqual(was);
		expect(awayFrom(wayOf(caches, toTown.id), end.x, end.y)).toBeLessThan(ON_THE_WAY_M);
		const fresh = deriveMap({ ...joined, layers: across });
		expect(kept.scene.lines).toEqual(fresh.scene.lines);
		expect(kept.scene.marks).toEqual(fresh.scene.marks);
		expect(kept.routes).toEqual(fresh.routes);
	});

	it('ends where it was drawn once that route is gone, or has no way', () => {
		const caches = createCaches();
		const drawn = lastOf(branch.path);
		deriveMap(
			{ ...input, routes: [...routes.filter(({ id }) => id !== toTown.id), branch] },
			caches,
		);
		expect(lastOf(wayOf(caches, branch.id))).toEqual(drawn);
		const unknown = routes.map((route) =>
			route.id === toTown.id ? { ...route, classId: 'canal' } : route,
		);
		deriveMap({ ...input, routes: [...unknown, branch] }, caches);
		expect(lastOf(wayOf(caches, branch.id))).toEqual(drawn);
	});

	it('holds on to nothing where routes hold on to one another in a ring: the first given is left open', () => {
		const caches = createCaches();
		// The road to the town is drawn to the branch, which is drawn to it; another holds on to itself.
		const ring = routes.map((route) =>
			route.id === toTown.id ? { ...route, to: { route: branch.id } } : route,
		);
		const self = { ...branch, id: 'routed_self', to: { route: 'routed_self' } };
		const { routes: found } = deriveMap({ ...input, routes: [...ring, branch, self] }, caches);
		expect(found).toHaveLength(ring.length + 2);
		// The road came first: its end lies where it was drawn, and the branch ends on it.
		expect(lastOf(wayOf(caches, toTown.id))).toEqual(lastOf(toTown.path));
		const end = lastOf(wayOf(caches, branch.id));
		expect(awayFrom(wayOf(caches, toTown.id), end.x, end.y)).toBeLessThan(ON_THE_WAY_M);
		expect(lastOf(wayOf(caches, self.id))).toEqual(lastOf(self.path));
	});

	it('may hold on to one route at both its ends, and to a route that holds on to another', () => {
		const caches = createCaches();
		// From the road to the town back to that road, and a spur off that loop.
		const loop: RouteFeature = {
			id: 'routed_loop',
			classId: 'trail',
			path: Float64Array.from([ax, ay, MIDDLE.x, MIDDLE.y + 4 * OFF_BY_M, bx, by]),
			corridorM: 60_000,
			from: { route: toTown.id },
			to: { route: toTown.id },
		};
		const spur: RouteFeature = {
			...branch,
			id: 'routed_spur',
			path: Float64Array.from([
				village?.x ?? 0,
				village?.y ?? 0,
				MIDDLE.x,
				MIDDLE.y + 4 * OFF_BY_M,
			]),
			to: { route: loop.id },
		};
		// Given with the spur first: it is made after the loop, which is made after the road.
		deriveMap({ ...input, routes: [spur, loop, ...routes] }, caches);
		const road = wayOf(caches, toTown.id);
		const looped = wayOf(caches, loop.id);
		expect(awayFrom(road, looped[0] ?? 0, looped[1] ?? 0)).toBeLessThan(ON_THE_WAY_M);
		const far = lastOf(looped);
		expect(awayFrom(road, far.x, far.y)).toBeLessThan(ON_THE_WAY_M);
		const end = lastOf(wayOf(caches, spur.id));
		expect(awayFrom(looped, end.x, end.y)).toBeLessThan(ON_THE_WAY_M);
	});
});
