// The app's own styles: what takes a click, and where a cue stands, is CSS.
import '../../routes/layout.css';
import { nameRoute, placePoint } from '@map/doc';
import { leastCorridorM } from '@map/engine';
import { routeGenerator } from '@map/packs';
import type { LineItem } from '@map/scene';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { notify } from '../notify';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import {
	BRUSH_MIN_PX,
	MAX_MAGNIFICATION,
	METERS_PER_MM,
	ROUTE_BRUSH_DEFAULT_PX,
	ROUTE_MIN_PX,
} from './config';
import { Editor } from './editor.svelte';
import EditorToolbar from './editor-toolbar.svelte';
import OutlinePanel from './outline-panel.svelte';
import { formatDistance } from './scale';
import { AREA_OPTION_KEYS as OPTION_KEYS, SHORTCUTS } from './shortcuts';
import { stageById } from './stages';
import ToolOptions from './tool-options.svelte';
import { finestBrushReason, toolAims, toolBrushes, toolById, toolLabel, toolsOf } from './tools';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const ROAD = toolById('route');
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const WEST = { x: -200_000, y: 0 };
const EAST = { x: 200_000, y: 0 };
const NORTH = { x: 0, y: -180_000 };
const SOUTH = { x: 0, y: 180_000 };
const BEYOND_THE_WORLD = { x: 5_000_000, y: 0 };
/** Open water east of the land. */
const OFFSHORE_NORTH = { x: 600_000, y: -150_000 };
const OFFSHORE_SOUTH = { x: 600_000, y: 150_000 };
/** Close enough that a mark is many pixels across and the brush a few kilometers wide. */
const MAGNIFICATION = 8;
/** A place is kept in whole coordinate units: two places a unit apart are one. */
const UNIT_M = 10;
/** A point worked out on a line lies on it to within what rounding leaves. */
const ON_THE_LINE_M = 0.01;

function square({ x, y }: Point, half: number): Float64Array {
	return Float64Array.from([
		x - half,
		y - half,
		x + half,
		y - half,
		x + half,
		y + half,
		x - half,
		y + half,
	]);
}

async function derived(editor: Editor): Promise<void> {
	await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
}

/** A level land in the stage where routes are drawn, with the tool that draws them in hand. */
async function world({ rain = false } = {}): Promise<Editor> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	if (!rain) editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.tool = 'route';
	await derived(editor);
	editor.view = { ...editor.view, magnification: MAGNIFICATION };
	return editor;
}

/** Puts a settlement on the map as the document's command does; gives the id it is named by. */
async function settle(
	editor: Editor,
	name: string,
	at: Point,
	classId = 'village',
): Promise<string> {
	const entityId = `e_${name.toLowerCase()}`;
	placePoint(editor.world.session, {
		entityId,
		featureId: `f_${name.toLowerCase()}`,
		kind: 'settlement',
		classId,
		name,
		at,
	});
	await derived(editor);
	return entityId;
}

/** Draws a route with the brush through points of the ground; gives its id, if one was drawn. */
async function draw(
	editor: Editor,
	through: readonly Point[],
	free = false,
): Promise<string | undefined> {
	const before = new Set(editor.routes.map(({ id }) => id));
	const [first, ...rest] = through.map((ground) => editor.pageOf(ground));
	if (!first) throw new Error('a stroke goes through a point at least');
	if (editor.beginRoute(first, free)) {
		editor.extendRoute(rest, free);
		editor.endRoute(rest.at(-1) ?? first, free);
	}
	await derived(editor);
	return editor.routes.find(({ id }) => !before.has(id))?.id;
}

/** A route drawn for certain. */
async function drawn(editor: Editor, through: readonly Point[], free = false): Promise<string> {
	const id = await draw(editor, through, free);
	if (id === undefined) throw new Error('no route was drawn');
	return id;
}

const routeOf = (editor: Editor, id: string) => {
	const route = editor.routes.find((each) => each.id === id);
	if (!route) throw new Error(`there is no route ${id}`);
	return route;
};
const linesOf = (editor: Editor, id: string): LineItem[] =>
	(editor.scene?.lines ?? []).filter(({ provenance }) => provenance[0] === id);
/** Every point of the ground a route's line is drawn through, in order. */
const groundOf = (editor: Editor, id: string): Point[] =>
	linesOf(editor, id).flatMap(({ runs }) =>
		runs.flatMap(({ points }) =>
			Array.from({ length: points.length / 2 }, (_, k) => ({
				x: points[k * 2] ?? 0,
				y: points[k * 2 + 1] ?? 0,
			})),
		),
	);
/** The point of the ground a share of the way along a route's line as it is drawn. */
const along = (editor: Editor, id: string, share = 0.5): Point => {
	const ground = groundOf(editor, id);
	const at = ground[Math.round((ground.length - 1) * share)];
	if (!at) throw new Error(`the map draws no line for ${id}`);
	return at;
};
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const endsOf = (path: Float64Array): [Point, Point] => [
	{ x: path[0] ?? 0, y: path[1] ?? 0 },
	{ x: path.at(-2) ?? 0, y: path.at(-1) ?? 0 },
];
/** How far a point lies from a line through points: from the nearest point of any stretch of it. */
function awayFrom(line: readonly Point[], { x, y }: Point): number {
	let least = Number.POSITIVE_INFINITY;
	for (let k = 0; k + 1 < line.length; k++) {
		const a = line[k] ?? { x: 0, y: 0 };
		const b = line[k + 1] ?? a;
		const lengthSquared = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
		const t =
			lengthSquared > 0
				? Math.min(
						1,
						Math.max(0, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / lengthSquared),
					)
				: 0;
		least = Math.min(least, Math.hypot(x - a.x - (b.x - a.x) * t, y - a.y - (b.y - a.y) * t));
	}
	return least;
}

describe('the Road tool', () => {
	it('belongs to Places, is called what the pack calls it, works with the brush, and does nothing where the world is only viewed', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		expect(toolsOf('places', editor.content).map(({ id }) => id)).toContain('route');
		expect(toolsOf('terrain').map(({ id }) => id)).not.toContain('route');
		expect(toolsOf('view').map(({ id }) => id)).not.toContain('route');
		expect(toolLabel(ROAD, editor.content)).toBe(editor.content.routes.label);
		expect(ROAD.shortcut).toBe('d');
		expect([toolBrushes(ROAD), toolAims(ROAD)]).toEqual([true, true]);
		editor.tool = 'route';
		expect([editor.stage, editor.tool]).toEqual(['places', 'route']);
		editor.stage = 'view';
		editor.tool = 'route';
		expect([editor.stage, editor.tool]).toEqual(['view', 'select']);
		expect(stageById('places').hint).toMatch(/routes/);
	});

	it('is no tool in a world whose pack has no routes', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		const none = { ...editor.content, routes: { ...editor.content.routes, classes: [] } };
		expect(toolsOf('places', none).map(({ id }) => id)).not.toContain('route');
	});

	it('offers the kinds of route the pack has, the first chosen, and takes another by its number', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		expect(editor.toolOptions(ROAD).map(({ label, chosen }) => ({ label, chosen }))).toEqual([
			{ label: 'Road', chosen: true },
			{ label: 'Trail', chosen: false },
			{ label: 'Railroad', chosen: false },
			{ label: 'Sea lane', chosen: false },
		]);
		editor.chooseToolOption(ROAD, 1);
		expect(editor.routeClass?.id).toBe('trail');
		expect(editor.toolOptions(ROAD).map(({ chosen }) => chosen)).toEqual([
			false,
			true,
			false,
			false,
		]);
		editor.chooseToolOption(ROAD, editor.content.routes.classes.length);
		expect(editor.routeClass?.id).toBe('trail');
	});

	// Regression: a sea lane is only drawn over water, so one dragged across land was saved but
	// never shown on the map.
	it('does not keep a sea lane drawn over land, and shows a notice', async () => {
		const editor = await world();
		const said = vi.spyOn(notify, 'info').mockImplementation(() => 0);
		const lane = editor.content.routes.classes.findIndex(({ id }) => id === 'sea-lane');
		editor.chooseToolOption(ROAD, lane);
		const { revision } = editor;
		expect(await draw(editor, [WEST, EAST], true)).toBeUndefined();
		expect(said).toHaveBeenCalledExactlyOnceWith(
			'A sea lane must cross water. Draw it across a sea or a lake.',
		);
		expect(editor.revision).toBe(revision);
		// A stroke at sea is kept, and so is one that starts on land and ends at sea.
		const atSea = await drawn(editor, [OFFSHORE_NORTH, OFFSHORE_SOUTH], true);
		expect(routeOf(editor, atSea).classId).toBe('sea-lane');
		const fromShore = await drawn(editor, [EAST, OFFSHORE_NORTH], true);
		expect(routeOf(editor, fromShore).classId).toBe('sea-lane');
		// A road can be drawn anywhere.
		editor.chooseToolOption(ROAD, 0);
		expect(routeOf(editor, await drawn(editor, [WEST, EAST], true)).classId).toBe('road');
		expect(said).toHaveBeenCalledOnce();
		said.mockRestore();
	});

	it('keeps a brush size of its own, wider than a brush that paints: neither size changes the other', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.viewport = { widthPx: 1_200, heightPx: 600 };
		editor.tool = 'land';
		const paints = editor.brushPx;
		editor.tool = 'route';
		expect(editor.brushPx).toBe(ROUTE_BRUSH_DEFAULT_PX);
		expect(editor.brushPx).toBeGreaterThan(paints);
		editor.resizeBrush(1);
		const draws = editor.brushPx;
		expect(draws).toBeGreaterThan(ROUTE_BRUSH_DEFAULT_PX);
		// A brush that paints is the size it was, and its own changes leave the Road tool's alone.
		editor.tool = 'zone';
		expect(editor.brushPx).toBe(paints);
		editor.resizeBrush(-1);
		expect(editor.brushPx).toBeLessThan(paints);
		editor.tool = 'route';
		expect(editor.brushPx).toBe(draws);
	});

	it('has a brush no narrower than the room a road is given, and says so where it stops', async () => {
		const editor = await world();
		editor.view = { ...editor.view, magnification: MAX_MAGNIFICATION };
		const leastPx = 2 * leastCorridorM(routeGenerator, METERS_PER_MM) * editor.pixelsPerMeter;
		expect(leastPx).toBeGreaterThan(BRUSH_MIN_PX);
		editor.brushPx = BRUSH_MIN_PX;
		// The size shown is the size that draws: the band is the room the road has.
		expect(editor.brush.paintPx).toBe(Math.ceil(leastPx));
		expect(editor.canShrinkBrush).toBe(false);
		expect(finestBrushReason(ROAD, editor.content)).toMatch(/finest brush for a route/);
		// A brush that paints goes finer there: its floor is the surface's, not a road's.
		editor.tool = 'zone';
		expect(editor.brush.paintPx).toBeLessThan(leastPx);
		expect(finestBrushReason(toolById('zone'), editor.content)).toMatch(
			/finest brush the map can draw/,
		);
	});
});

describe('drawing a road', () => {
	it('draws what the brush took as one undo step: a route of the kind chosen, with the room the brush is wide', async () => {
		const editor = await world();
		const undoable = editor.world.session.undo.undoStack.length;
		const roomM = editor.brush.paintPx / 2 / editor.pixelsPerMeter;
		const id = await drawn(editor, [WEST, EAST]);
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable + 1);
		expect(editor.routes).toHaveLength(1);
		const road = routeOf(editor, id);
		expect(road.classId).toBe('road');
		expect(Math.abs(road.corridorM - roomM)).toBeLessThan(UNIT_M);
		expect(road).not.toHaveProperty('from');
		expect(road).not.toHaveProperty('to');
		const [from, to] = endsOf(road.path);
		expect(apart(from, WEST)).toBeLessThan(UNIT_M);
		expect(apart(to, EAST)).toBeLessThan(UNIT_M);
		// The map draws its way: a line from one end to the other, as long as the listing says.
		const ground = groundOf(editor, id);
		expect(apart(ground[0] ?? EAST, from)).toBeLessThan(ON_THE_LINE_M);
		expect(apart(ground.at(-1) ?? WEST, to)).toBeLessThan(ON_THE_LINE_M);
		expect(editor.routeListing(id)?.lengthM).toBeGreaterThanOrEqual(apart(from, to));
		// Drawing selects nothing: the road is seen as it is drawn.
		expect([editor.selectedRouteId, editor.selectedId]).toEqual([undefined, undefined]);
		editor.undo();
		expect(editor.routes).toEqual([]);
		await derived(editor);
		expect(editor.scene?.lines).toBeUndefined();
		expect(editor.routeListing(id)).toBeUndefined();
	});

	it('finds its way inside the band the brush took', async () => {
		const editor = await world();
		const roomM = editor.brush.paintPx / 2 / editor.pixelsPerMeter;
		const bend = { x: 0, y: 150_000 };
		const id = await drawn(editor, [WEST, bend, EAST]);
		const stroke = [WEST, bend, EAST];
		// The lattice the way is searched through steps a little past the brush's own edge, and a bend is rounded a little past it.
		const pastM = (routeGenerator.stepMm + routeGenerator.roundPastMm) * METERS_PER_MM;
		for (const point of groundOf(editor, id)) {
			expect(awayFrom(stroke, point)).toBeLessThanOrEqual(roomM + pastM);
		}
		// It went by the bend, not straight across.
		expect(Math.max(...groundOf(editor, id).map(({ y }) => y))).toBeGreaterThan(100_000);
	});

	it('shows the band the brush took while it is drawn, and until the map shows the road', async () => {
		const editor = await world();
		expect(editor.trailRings).toBeUndefined();
		expect(editor.beginRoute(editor.pageOf(WEST))).toBe(true);
		expect(editor.drawingRoute).toBe(true);
		editor.extendRoute([editor.pageOf(NORTH), editor.pageOf(EAST)]);
		expect(editor.trailRings).toHaveLength(1);
		// The band is as wide as the brush: the room the road will have.
		const [band] = editor.trailRings ?? [];
		const ys = Array.from({ length: (band?.length ?? 0) / 2 }, (_, k) => band?.[k * 2 + 1] ?? 0);
		const west = editor.pageOf(WEST);
		const brushM = editor.brush.paintPx / editor.pixelsPerMeter;
		expect(Math.max(...ys) - west.y).toBeGreaterThan(brushM * 0.4);
		expect(Math.max(...ys) - west.y).toBeLessThan(brushM * 0.6);
		editor.endRoute(editor.pageOf(EAST));
		expect(editor.drawingRoute).toBe(false);
		expect(editor.routes).toHaveLength(1);
		expect(editor.trailRings).toHaveLength(1);
		await derived(editor);
		expect(editor.trailRings).toBeUndefined();
	});

	it('keeps the stroke as the line the brush took, in no more points than say where it went', async () => {
		const editor = await world();
		const STEPS = 200;
		const bend = { x: 0, y: 120_000 };
		const leg = (from: Point, to: Point) =>
			Array.from({ length: STEPS + 1 }, (_, k) => ({
				x: from.x + ((to.x - from.x) * k) / STEPS,
				y: from.y + ((to.y - from.y) * k) / STEPS,
			}));
		const taken = [...leg(WEST, bend), ...leg(bend, EAST)];
		const id = await drawn(editor, taken);
		const { path } = routeOf(editor, id);
		// Two straight legs: their three ends say all of it, give or take the ground's own turn.
		expect(path.length / 2).toBeLessThan(12);
		const kept = Array.from({ length: path.length / 2 }, (_, k) => ({
			x: path[k * 2] ?? 0,
			y: path[k * 2 + 1] ?? 0,
		}));
		const pixelM = 1 / editor.pixelsPerMeter;
		for (const point of taken) expect(awayFrom(kept, point)).toBeLessThan(pixelM * 2);
	});

	it('draws nothing for a press that goes nowhere, nor beyond the world, nor where the world is only viewed', async () => {
		const editor = await world();
		const { revision } = editor;
		expect(await draw(editor, [WEST])).toBeUndefined();
		// Less than a few pixels from end to end is no road either.
		const shortM = (ROUTE_MIN_PX - 2) / editor.pixelsPerMeter;
		expect(await draw(editor, [WEST, { x: WEST.x + shortM, y: WEST.y }])).toBeUndefined();
		expect(editor.trailRings).toBeUndefined();
		expect(editor.beginRoute(BEYOND_THE_WORLD)).toBe(false);
		expect(editor.drawingRoute).toBe(false);
		editor.stage = 'view';
		expect(editor.beginRoute(editor.pageOf(WEST))).toBe(false);
		editor.aimRoute(editor.pageOf(WEST));
		expect(editor.routeHold).toBeUndefined();
		expect(editor.revision).toBe(revision);
		expect(editor.routes).toEqual([]);
	});

	it('keeps a stroke that leaves the world inside it', async () => {
		const editor = await world();
		const id = await drawn(editor, [EAST, BEYOND_THE_WORLD]);
		const [, to] = endsOf(routeOf(editor, id).path);
		expect(to.x).toBe(editor.bounds.maxX);
	});

	it('gives up the stroke being drawn on Escape, with another tool, and in another stage', async () => {
		const editor = await world();
		const begun = () => {
			editor.beginRoute(editor.pageOf(WEST));
			editor.extendRoute([editor.pageOf(EAST)]);
			expect(editor.drawingRoute).toBe(true);
		};
		begun();
		editor.cancelStroke();
		expect([editor.drawingRoute, editor.trailRings]).toEqual([false, undefined]);
		begun();
		editor.tool = 'select';
		expect([editor.drawingRoute, editor.trailRings]).toEqual([false, undefined]);
		editor.tool = 'route';
		begun();
		editor.stage = 'terrain';
		expect([editor.drawingRoute, editor.trailRings]).toEqual([false, undefined]);
		// Let go with nothing being drawn, nothing is drawn.
		editor.stage = 'places';
		editor.endRoute(editor.pageOf(EAST));
		expect(editor.routes).toEqual([]);
	});

	it('gives up the stroke being drawn when a tool at hand in every stage is taken up', async () => {
		const editor = await world();
		for (const tool of ['pan', 'measure'] as const) {
			editor.tool = 'route';
			editor.beginRoute(editor.pageOf(WEST));
			editor.extendRoute([editor.pageOf(EAST)]);
			expect(editor.drawingRoute).toBe(true);
			editor.tool = tool;
			expect([editor.drawingRoute, editor.trailRings]).toEqual([false, undefined]);
		}
	});

	it('is of the kind chosen when it is let go: one being drawn becomes what is chosen', async () => {
		const editor = await world();
		editor.beginRoute(editor.pageOf(WEST));
		editor.extendRoute([editor.pageOf(EAST)]);
		editor.chooseToolOption(ROAD, 1);
		editor.endRoute(editor.pageOf(EAST));
		expect(editor.routes[0]?.classId).toBe('trail');
		// The next is what is still chosen.
		const next = await drawn(editor, [NORTH, SOUTH]);
		expect(routeOf(editor, next).classId).toBe('trail');
	});
});

describe('a road and the settlements', () => {
	/** A settlement at either end of the land, each well clear of the other's reach. */
	async function settled(): Promise<{ editor: Editor; holt: string; wick: string }> {
		const editor = await world();
		const holt = await settle(editor, 'Holt', WEST);
		const wick = await settle(editor, 'Wick', EAST, 'town');
		return { editor, holt, wick };
	}
	/** A point the brush touches a settlement from, without being on it. */
	const beside = (editor: Editor, at: Point): Point => ({
		x: at.x,
		y: at.y + (editor.brush.paintPx / 2 - 2) / editor.pixelsPerMeter,
	});

	it('shows, before the press, the settlement a stroke begun there would run from: the one the brush touches', async () => {
		const { editor, holt } = await settled();
		editor.aimRoute(editor.pageOf(beside(editor, WEST)));
		expect(editor.routeHold?.end).toEqual({ point: holt });
		expect(editor.routeHold?.at).toMatchObject(WEST);
		// A ring stands round its mark, clear of it.
		const [ring] = editor.routeSnaps;
		const mark = editor.pageOf(WEST);
		expect(apart(ring ?? NORTH, mark)).toBeLessThan(1);
		expect(ring?.radiusM).toBeGreaterThan(editor.shapesReachM('village'));
		// Farther off than the brush reaches, nothing is held on to.
		const reachM =
			editor.brush.paintPx / 2 / editor.pixelsPerMeter + editor.shapesReachM('village');
		editor.aimRoute(editor.pageOf({ x: WEST.x, y: WEST.y + reachM * 1.2 }));
		expect(editor.routeHold).toBeUndefined();
		expect(editor.routeSnaps).toEqual([]);
		editor.aimRoute(editor.pageOf(WEST));
		expect(editor.routeHold).toBeDefined();
		editor.aimRoute(undefined);
		expect(editor.routeHold).toBeUndefined();
	});

	it('runs from the settlement it was begun on to the one it is let go on, each where it stands', async () => {
		const { editor, holt, wick } = await settled();
		editor.beginRoute(editor.pageOf(beside(editor, WEST)));
		// While it is drawn the brush says what it would end on: nothing in open country.
		editor.extendRoute([editor.pageOf(NORTH)]);
		expect(editor.routeHold).toBeUndefined();
		expect(editor.routeSnaps).toHaveLength(1);
		editor.extendRoute([editor.pageOf(beside(editor, EAST))]);
		expect(editor.routeHold?.end).toEqual({ point: wick });
		expect(editor.routeSnaps).toHaveLength(2);
		editor.endRoute(editor.pageOf(beside(editor, EAST)));
		expect(editor.routeSnaps).toEqual([]);
		const [road] = editor.routes;
		expect(road).toMatchObject({ from: { point: holt }, to: { point: wick } });
		// Its stroke begins and ends where the settlements stood, not where the brush was.
		const [from, to] = endsOf(road?.path ?? new Float64Array());
		expect(apart(from, WEST)).toBeLessThan(UNIT_M);
		expect(apart(to, EAST)).toBeLessThan(UNIT_M);
		await derived(editor);
		const ground = groundOf(editor, road?.id ?? '');
		expect(apart(ground[0] ?? NORTH, WEST)).toBeLessThan(ON_THE_LINE_M);
		expect(apart(ground.at(-1) ?? NORTH, EAST)).toBeLessThan(ON_THE_LINE_M);
		expect(editor.routeListing(road?.id)).toMatchObject({
			title: 'Holt to Wick',
			label: 'Road',
			noun: 'road',
		});
	});

	it('holds on to nothing with the key that leaves an end free: it runs from where the brush was', async () => {
		const { editor } = await settled();
		editor.aimRoute(editor.pageOf(beside(editor, WEST)), true);
		expect(editor.routeHold).toBeUndefined();
		const from = beside(editor, WEST);
		const to = beside(editor, EAST);
		const id = await drawn(editor, [from, to], true);
		const road = routeOf(editor, id);
		expect(road).not.toHaveProperty('from');
		expect(road).not.toHaveProperty('to');
		expect(apart(endsOf(road.path)[0], from)).toBeLessThan(UNIT_M);
		expect(editor.routeListing(id)).not.toHaveProperty('title');
	});

	it('goes where its settlements go, and from where it was drawn once one is gone', async () => {
		const { editor, holt, wick } = await settled();
		const id = await drawn(editor, [WEST, EAST]);
		const moved = { x: EAST.x, y: EAST.y + 80_000 };
		editor.startMoving(wick);
		await editor.dropMoving(editor.pageOf(moved), true);
		await derived(editor);
		expect(apart(groundOf(editor, id).at(-1) ?? WEST, moved)).toBeLessThan(UNIT_M);
		expect(routeOf(editor, id).to).toEqual({ point: wick });
		// With the town off the map the road ends where its stroke did, and is told by one town.
		editor.removeName(wick);
		await derived(editor);
		expect(routeOf(editor, id)).not.toHaveProperty('to');
		expect(apart(groundOf(editor, id).at(-1) ?? WEST, EAST)).toBeLessThan(UNIT_M);
		expect(editor.routeListing(id)?.title).toBe('From Holt');
		editor.undo();
		await derived(editor);
		expect(routeOf(editor, id)).toMatchObject({ from: { point: holt }, to: { point: wick } });
	});

	it('does not end on the settlement it began on: let go beside it, it ends where the brush is', async () => {
		const { editor, holt } = await settled();
		const off = { x: WEST.x + 12_000, y: WEST.y };
		editor.beginRoute(editor.pageOf(WEST));
		editor.extendRoute([editor.pageOf(off)]);
		// The brush still touches Holt, and holds on to nothing more.
		expect(editor.routeHold).toBeUndefined();
		editor.endRoute(editor.pageOf(off));
		const [road] = editor.routes;
		expect(road).toMatchObject({ from: { point: holt } });
		expect(road).not.toHaveProperty('to');
		expect(apart(endsOf(road?.path ?? new Float64Array())[1], off)).toBeLessThan(UNIT_M);
	});

	it('takes the nearest of the settlements its brush touches', async () => {
		const editor = await world();
		const near = { x: WEST.x + 9_000, y: WEST.y };
		const holt = await settle(editor, 'Holt', WEST);
		const wick = await settle(editor, 'Wick', near);
		editor.aimRoute(editor.pageOf({ x: WEST.x + 1_000, y: WEST.y }));
		expect(editor.routeHold?.end).toEqual({ point: holt });
		editor.aimRoute(editor.pageOf({ x: near.x - 1_000, y: near.y }));
		expect(editor.routeHold?.end).toEqual({ point: wick });
	});

	it('bridges the river it crosses, and its bridge is no mark to point at: a settlement can stand on it', async () => {
		const editor = await world({ rain: true });
		const [river] = await immediateEngine.pick(editor.world.summary.id, 0, 0, {
			reachM: LAND_HALF_M,
			stepM: 10_000,
			only: 'watercourse',
		});
		const [course] = river?.lines ?? [];
		if (!course) throw new Error('the land has no river');
		// Halfway down its course the river carries water: a stroke straight across it there,
		// well clear of it at either end.
		const middle = Math.floor(course.length / 4) * 2;
		const water = { x: course[middle] ?? 0, y: course[middle + 1] ?? 0 };
		const flowX = (course[middle + 2] ?? 0) - (course[middle - 2] ?? 0);
		const flowY = (course[middle + 3] ?? 0) - (course[middle - 1] ?? 0);
		const flow = Math.hypot(flowX, flowY);
		const ACROSS_M = 40_000;
		const across = { x: (-flowY / flow) * ACROSS_M, y: (flowX / flow) * ACROSS_M };
		const id = await drawn(editor, [
			{ x: water.x - across.x, y: water.y - across.y },
			{ x: water.x + across.x, y: water.y + across.y },
		]);
		// From one bank to the other it crosses once, or once more than it crosses back.
		const bridges = (editor.scene?.marks ?? []).filter((mark) =>
			mark.id.startsWith(`bridge/${id}/`),
		);
		expect(bridges.length % 2).toBe(1);
		const [bridge] = bridges;
		const at = editor.pageOf({ x: bridge?.x ?? 0, y: bridge?.y ?? 0 });
		expect(editor.markAt(at)).toBeUndefined();
		editor.tool = 'point';
		editor.aimPoint(at, true);
		await expect.poll(() => editor.pointGhost).toBeDefined();
		// Removing the road removes its bridges: they are nothing kept.
		editor.removeRoute(id);
		await derived(editor);
		expect(editor.scene?.marks ?? []).toEqual([]);
	});
});

describe('a road and other roads', () => {
	/** A road from west to east across the land. */
	async function trunked(): Promise<{ editor: Editor; trunk: string }> {
		const editor = await world();
		const trunk = await drawn(editor, [WEST, EAST]);
		return { editor, trunk };
	}

	it('shows, before the press, where a stroke begun on a road would join it: the point of it nearest', async () => {
		const { editor, trunk } = await trunked();
		const on = along(editor, trunk);
		const off = { x: on.x, y: on.y + 6_000 };
		editor.aimRoute(editor.pageOf(off));
		expect(editor.routeHold?.end).toEqual({ route: trunk });
		const at = editor.routeHold?.at ?? NORTH;
		expect(awayFrom(groundOf(editor, trunk), at)).toBeLessThan(ON_THE_LINE_M);
		// It is the point of the line nearest the brush where both are drawn: to within a pixel.
		expect(apart(at, off)).toBeLessThan(apart(on, off) + 1 / editor.pixelsPerMeter);
		// A small ring stands at that point of the road.
		const [ring] = editor.routeSnaps;
		expect(apart(ring ?? NORTH, editor.pageOf(at))).toBeLessThan(2 / editor.pixelsPerMeter);
		expect(ring?.radiusM).toBeLessThan(editor.brush.paintPx / 2 / editor.pixelsPerMeter);
	});

	it('joins the road it is let go on, and ends on that road’s line', async () => {
		const { editor, trunk } = await trunked();
		const on = along(editor, trunk);
		const id = await drawn(editor, [SOUTH, { x: on.x, y: on.y + 5_000 }]);
		const branch = routeOf(editor, id);
		expect(branch.to).toEqual({ route: trunk });
		expect(branch).not.toHaveProperty('from');
		const end = groundOf(editor, id).at(-1) ?? SOUTH;
		expect(awayFrom(groundOf(editor, trunk), end)).toBeLessThan(ON_THE_LINE_M);
		// The road it joins is the road it was.
		expect(editor.routes.map((route) => route.id).sort()).toEqual([id, trunk].sort());
	});

	it('begins on the road it was pressed on, and lets that end go once the road is off the map', async () => {
		const { editor, trunk } = await trunked();
		const on = along(editor, trunk, 0.3);
		const id = await drawn(editor, [on, NORTH]);
		expect(routeOf(editor, id).from).toEqual({ route: trunk });
		const begins = () => groundOf(editor, id)[0] ?? SOUTH;
		expect(awayFrom(groundOf(editor, trunk), begins())).toBeLessThan(ON_THE_LINE_M);
		const joined = { ...begins() };
		editor.removeRoute(trunk);
		await derived(editor);
		expect(routeOf(editor, id)).not.toHaveProperty('from');
		// It begins where it was drawn from: the point of the road it had joined.
		expect(apart(begins(), joined)).toBeLessThan(UNIT_M);
		editor.undo();
		await derived(editor);
		expect(routeOf(editor, id).from).toEqual({ route: trunk });
	});

	it('joins no road that has left the map, though the map still shows its line', async () => {
		const { editor, trunk } = await trunked();
		const on = along(editor, trunk);
		const beside = { x: on.x, y: on.y + 5_000 };
		// Off the map by an undo or another hand: the scene that shows it gone is still on its way.
		editor.removeRoute(trunk);
		expect(linesOf(editor, trunk).length).toBeGreaterThan(0);
		editor.aimRoute(editor.pageOf(beside));
		expect(editor.routeHold).toBeUndefined();
		const id = await drawn(editor, [SOUTH, beside]);
		expect(routeOf(editor, id)).not.toHaveProperty('to');
		expect(apart(groundOf(editor, id).at(-1) ?? SOUTH, beside)).toBeLessThan(UNIT_M);
		expect(editor.trailRings).toBeUndefined();
	});

	it('prefers a settlement the brush touches to a road it touches too', async () => {
		const { editor, trunk } = await trunked();
		const on = along(editor, trunk);
		const holt = await settle(editor, 'Holt', { x: on.x, y: on.y + 4_000 });
		editor.aimRoute(editor.pageOf(on));
		expect(editor.routeHold?.end).toEqual({ point: holt });
		// Begun at the settlement, the brush that still touches the road ends on the road.
		editor.beginRoute(editor.pageOf(on));
		editor.extendRoute([editor.pageOf({ x: on.x + 30_000, y: on.y + 2_000 })]);
		expect(editor.routeHold?.end).toEqual({ route: trunk });
		editor.cancelStroke();
	});

	it('leaves a road and joins it again farther on, and not where the brush still lies on its start', async () => {
		const { editor, trunk } = await trunked();
		const from = along(editor, trunk, 0.2);
		const to = along(editor, trunk, 0.8);
		editor.beginRoute(editor.pageOf(from));
		// A little way along the same road the brush has not left where it began.
		editor.extendRoute([editor.pageOf({ x: from.x + 8_000, y: from.y })]);
		expect(editor.routeHold).toBeUndefined();
		editor.extendRoute([editor.pageOf({ x: 0, y: 120_000 }), editor.pageOf(to)]);
		expect(editor.routeHold?.end).toEqual({ route: trunk });
		editor.endRoute(editor.pageOf(to));
		const loop = editor.routes.find(({ id }) => id !== trunk);
		expect(loop).toMatchObject({ from: { route: trunk }, to: { route: trunk } });
		await derived(editor);
		const ground = groundOf(editor, loop?.id ?? '');
		for (const end of [ground[0], ground.at(-1)]) {
			expect(awayFrom(groundOf(editor, trunk), end ?? NORTH)).toBeLessThan(ON_THE_LINE_M);
		}
		expect(apart(ground[0] ?? NORTH, ground.at(-1) ?? NORTH)).toBeGreaterThan(100_000);
	});
});

describe('roads on the map', () => {
	async function roaded(): Promise<{ editor: Editor; road: string; holt: string; wick: string }> {
		const editor = await world();
		const holt = await settle(editor, 'Holt', WEST);
		const wick = await settle(editor, 'Wick', EAST, 'town');
		const road = await drawn(editor, [WEST, EAST]);
		editor.tool = 'select';
		return { editor, road, holt, wick };
	}

	it('are found by a pointer where their line is drawn, outlined along it, and selected by a click', async () => {
		const { editor, road } = await roaded();
		const on = editor.pageOf(along(editor, road));
		editor.pointAt(on);
		await expect.poll(() => editor.pointed?.found[0]?.routeId).toBe(road);
		expect(editor.pointed?.found[0]?.thing).toEqual({ type: 'route', classId: 'road' });
		const [pointed] = editor.outlines;
		expect(pointed?.chosen).toBe(false);
		expect(pointed?.lines.length).toBeGreaterThan(0);
		expect(pointed?.rings).toEqual([]);
		await editor.clickAt(on);
		expect([editor.selectedRouteId, editor.selectedId]).toEqual([road, undefined]);
		expect(editor.naming).toBeUndefined();
		// What is selected is outlined once, as what is chosen.
		expect(editor.outlines.map(({ chosen }) => chosen)).toEqual([true]);
		// A second click goes to what lies under it: the land, which has no name yet.
		await editor.clickAt(on);
		expect(editor.selectedRouteId).toBeUndefined();
		const naming = editor.naming;
		expect(
			naming && 'candidates' in naming && naming.candidates.map(({ thing }) => thing.type),
		).toEqual(['landmass']);
		// Off the line, the road is not what is meant.
		editor.cancelNaming();
		editor.pointAt({ x: on.x, y: on.y + 30_000 });
		await expect.poll(() => editor.pointed?.found[0]?.thing.type).toBe('landmass');
	});

	it('lie under a settlement’s mark and over the land: the mark is what a click there means', async () => {
		const { editor, road, holt } = await roaded();
		await editor.clickAt(editor.pageOf(WEST));
		expect([editor.selectedId, editor.selectedRouteId]).toEqual([holt, undefined]);
		// A second click there goes to the road under the mark.
		await editor.clickAt(editor.pageOf(WEST));
		expect([editor.selectedId, editor.selectedRouteId]).toEqual([undefined, road]);
	});

	it('are told by what they run between, with what they are and how long their way is', async () => {
		const { editor, road } = await roaded();
		const listed = editor.routeListing(road);
		expect(listed).toMatchObject({ id: road, title: 'Holt to Wick', label: 'Road', noun: 'road' });
		expect(listed?.lengthM).toBeGreaterThanOrEqual(apart(WEST, EAST));
		expect(listed?.lengthM).toBeLessThan(apart(WEST, EAST) * 1.2);
		editor.tool = 'route';
		editor.chooseToolOption(ROAD, 1);
		const toNowhere = await drawn(editor, [EAST, SOUTH]);
		expect(editor.routeListing(toNowhere)).toMatchObject({
			title: 'From Wick',
			label: 'Trail',
			noun: 'trail',
		});
		const fromNowhere = await drawn(editor, [NORTH, WEST]);
		expect(editor.routeListing(fromNowhere)?.title).toBe('To Holt');
		const free = await drawn(editor, [NORTH, SOUTH], true);
		expect(editor.routeListing(free)).not.toHaveProperty('title');
		expect(editor.routeListings.map(({ id }) => id).sort()).toEqual(
			[road, toNowhere, fromNowhere, free].sort(),
		);
		expect(editor.routeListing('f_nowhere')).toBeUndefined();
	});

	it('are told by where they lead: one that joins a road, by the towns that road runs between', async () => {
		const { editor, road, wick } = await roaded();
		editor.tool = 'route';
		editor.chooseToolOption(ROAD, 1);
		const on = along(editor, road);
		const trail = await drawn(editor, [SOUTH, { x: on.x, y: on.y + 5_000 }]);
		expect(routeOf(editor, trail).to).toEqual({ route: road });
		expect(editor.routeListing(trail)).toMatchObject({
			title: 'To the Holt–Wick road',
			label: 'Trail',
		});
		// It is told by the names as they are now, and by nothing once the road it joins is gone.
		editor.rename(wick);
		editor.commitName('Wickham');
		expect(editor.routeListing(trail)?.title).toBe('To the Holt–Wickham road');
		editor.removeRoute(road);
		await derived(editor);
		expect(editor.routeListing(trail)).not.toHaveProperty('title');
	});

	it('are taken off the map as one undo step, and are selected no more once they are gone', async () => {
		const { editor, road, holt } = await roaded();
		const undoable = editor.world.session.undo.undoStack.length;
		editor.selectRoute(road);
		editor.removeSelected();
		expect(editor.routes).toEqual([]);
		expect(editor.selectedRouteId).toBeUndefined();
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable + 1);
		await derived(editor);
		expect(editor.scene?.lines).toBeUndefined();
		editor.undo();
		expect(editor.routes.map(({ id }) => id)).toEqual([road]);
		// With a name selected, it is the name that goes.
		editor.select(holt);
		editor.removeSelected();
		expect(editor.entity(holt)).toBeUndefined();
		expect(editor.routes.map(({ id }) => id)).toEqual([road]);
	});

	it('are selected one at a time with names: a name selected lets go of a road, and a road of a name', async () => {
		const { editor, road, holt } = await roaded();
		editor.selectRoute(road);
		editor.select(holt);
		expect([editor.selectedId, editor.selectedRouteId]).toEqual([holt, undefined]);
		editor.selectRoute(road);
		expect([editor.selectedId, editor.selectedRouteId]).toEqual([undefined, road]);
		editor.selectRoute('f_nowhere');
		expect(editor.selectedRouteId).toBeUndefined();
		editor.selectRoute(road);
		editor.escape();
		expect(editor.selectedRouteId).toBeUndefined();
	});

	it('are brought into view from their listing, and left where they are when they are in view', async () => {
		const { editor, road } = await roaded();
		const before = editor.view;
		editor.revealRoute(road);
		expect(editor.selectedRouteId).toBe(road);
		expect(editor.view).toBe(before);
		// From far off at the closest magnification, the view goes to the middle of its line.
		editor.view = { centerX: 2_500_000, centerY: 900_000, magnification: MAX_MAGNIFICATION };
		editor.select(undefined);
		editor.revealRoute(road);
		expect(editor.selectedRouteId).toBe(road);
		const middle = { x: editor.view.centerX, y: editor.view.centerY };
		const drawnAt = groundOf(editor, road).map((ground) => editor.pageOf(ground));
		expect(awayFrom(drawnAt, middle)).toBeLessThan(1 / editor.pixelsPerMeter);
	});

	it('are selected where the world is only viewed, said by what they are, and neither drawn nor removed', async () => {
		const { editor, road } = await roaded();
		editor.stage = 'view';
		const { revision } = editor;
		const on = editor.pageOf(along(editor, road));
		editor.pointAt(on);
		await expect.poll(() => editor.pointed?.found[0]?.routeId).toBe(road);
		await editor.clickAt(on);
		expect(editor.selectedRouteId).toBe(road);
		editor.removeSelected();
		editor.removeRoute(road);
		expect(editor.beginRoute(editor.pageOf(NORTH))).toBe(false);
		editor.keyRoute(editor.pageOf(NORTH));
		expect(editor.drawingRoute).toBe(false);
		expect(editor.revision).toBe(revision);
		expect(editor.routes.map(({ id }) => id)).toEqual([road]);
	});
});

describe('roads in the editor’s parts', () => {
	afterEach(() => vi.restoreAllMocks());

	const option = (name: string) => page.getByRole('radio', { name });
	const button = (name: string) => page.getByRole('button', { name, exact: true });
	const canvas = () => page.getByRole('application', { name: 'Map canvas' });
	const region = (name: string) => page.getByRole('region', { name, exact: true });
	const cue = () => document.querySelector('[data-slot="point-cue"]')?.textContent?.trim();
	const keyPointer = () => document.querySelector<HTMLElement>('[data-slot="key-pointer"]');

	/** The canvas with a land on it, a settlement at either end and the Road tool in hand. */
	async function shown(): Promise<{ editor: Editor; holt: string; wick: string }> {
		const editor = await world();
		const holt = await settle(editor, 'Holt', WEST);
		const wick = await settle(editor, 'Wick', EAST, 'town');
		render(EditorPart, { component: CanvasPart, editor });
		const host = canvas().element().getBoundingClientRect();
		await expect.poll(() => editor.viewport.widthPx).toBe(host.width);
		return { editor, holt, wick };
	}

	/** A pointer event of the mouse at a point of the canvas, in pixels from its corner. */
	function pointer(type: string, at: Point, altKey = false): void {
		const host = canvas().element();
		const { left, top } = host.getBoundingClientRect();
		host.dispatchEvent(
			new PointerEvent(type, {
				pointerId: 1,
				button: 0,
				bubbles: true,
				altKey,
				clientX: left + at.x,
				clientY: top + at.y,
			}),
		);
	}

	it('lists the kinds of route in the options bar, each with its number key', async () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.tool = 'route';
		render(EditorPart, { component: ToolOptions, editor });
		await expect.element(page.getByRole('group', { name: 'What to draw' })).toBeVisible();
		for (const [index, { label }] of editor.content.routes.classes.entries()) {
			await expect.element(option(label)).toHaveAttribute('aria-keyshortcuts', OPTION_KEYS[index]);
		}
		await expect.element(option('Road')).toBeChecked();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await option('Trail').click();
		expect(editor.routeClass?.id).toBe('trail');
		await expect.element(option('Trail')).toBeChecked();
		// Off the bar again: a pointer left on it holds a tooltip open over the tests that follow.
		await option('Trail').unhover();
	});

	it('has the brush’s size in the toolbar, with its keys, as a brush that paints has', async () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.tool = 'route';
		render(EditorPart, { component: EditorToolbar, editor });
		await expect.element(page.getByRole('radio', { name: 'Route', exact: true })).toBeChecked();
		await expect
			.element(button('Larger brush'))
			.toHaveAttribute('aria-keyshortcuts', SHORTCUTS.brushLarger);
		await expect
			.element(button('Smaller brush'))
			.toHaveAttribute('aria-keyshortcuts', SHORTCUTS.brushSmaller);
		expect((await axe.run(document.body)).violations).toEqual([]);
		const { paintPx } = editor.brush;
		await button('Larger brush').click();
		expect(editor.brush.paintPx).toBeGreaterThan(paintPx);
		await button('Larger brush').unhover();
		// With a tool that takes no brush there is nothing to size.
		editor.tool = 'select';
		await expect.element(button('Larger brush')).not.toBeInTheDocument();
	});

	it('lists roads in the outline after the names, each by what it runs between, to select and to remove', async () => {
		const editor = await world();
		await settle(editor, 'Holt', WEST);
		await settle(editor, 'Wick', EAST, 'town');
		const road = await drawn(editor, [WEST, EAST]);
		editor.chooseToolOption(ROAD, 1);
		const trail = await drawn(editor, [NORTH, SOUTH], true);
		render(EditorPart, { component: OutlinePanel, editor });
		const roads = region('Routes');
		await expect.element(roads).toBeVisible();
		const rows = () => roads.getByRole('listitem').elements();
		const length = (id: string) =>
			formatDistance(editor.routeListing(id)?.lengthM ?? 0, editor.units);
		expect(
			rows().map((row) => row.querySelector('button')?.textContent?.replace(/\s+/g, ' ').trim()),
		).toEqual([`Holt to Wick Road, ${length(road)}`, `Trail ${length(trail)}`]);
		// The names come first: a road is listed after everything named.
		const headings = page.getByRole('heading', { level: 3 }).elements();
		expect(headings.at(-1)?.textContent?.trim()).toBe('Routes');
		expect((await axe.run(document.body)).violations).toEqual([]);
		const row = roads.getByRole('button', { name: /^Holt to Wick/ });
		await row.click();
		expect(editor.selectedRouteId).toBe(road);
		await expect.element(row).toHaveAttribute('aria-current', 'true');
		await expect.element(row).toHaveAttribute('aria-keyshortcuts', 'F2 Delete');
		expect((await axe.run(document.body)).violations).toEqual([]);
		// Delete on its row removes it; the other is removed by its button.
		await userEvent.keyboard('{Delete}');
		await expect.poll(() => editor.routes.map(({ id }) => id)).toEqual([trail]);
		await button(`Remove the trail: ${length(trail)}`).click();
		await expect.poll(() => editor.routes).toEqual([]);
		await expect.element(roads).not.toBeInTheDocument();
	});

	it('shows all of a road on a double click on its row, as finding a name does', async () => {
		const editor = await world();
		await settle(editor, 'Holt', WEST);
		await settle(editor, 'Wick', EAST, 'town');
		const road = await drawn(editor, [WEST, EAST]);
		render(EditorPart, { component: OutlinePanel, editor });
		// In view, off the middle: a click selects it and leaves the map where it is.
		editor.view = { ...editor.view, centerX: NORTH.x, centerY: NORTH.y };
		const view = editor.view;
		const row = region('Routes').getByRole('button', { name: /^Holt to Wick/ });
		await row.click();
		expect(editor.selectedRouteId).toBe(road);
		expect(editor.view).toBe(view);
		editor.zoomBy(4, editor.screenOf(NORTH));
		await row.dblClick();
		const { minX, minY, maxX, maxY } = editor.pageShown;
		for (const { x, y } of groundOf(editor, road).map((ground) => editor.pageOf(ground))) {
			expect(x > minX && x < maxX && y > minY && y < maxY).toBe(true);
		}
	});

	it('names a road from its row in the outline, renames it, and takes its name off by typing none', async () => {
		const editor = await world();
		await settle(editor, 'Holt', WEST);
		await settle(editor, 'Wick', EAST, 'town');
		const road = await drawn(editor, [WEST, EAST]);
		render(EditorPart, { component: OutlinePanel, editor });
		const roads = region('Routes');
		await button('Name the road: Holt to Wick').click();
		expect(editor.selectedRouteId).toBe(road);
		expect(editor.naming).toEqual({ route: road });
		const steps = editor.world.session.undo.undoStack.length;
		editor.commitName("  The King's Road ");
		await derived(editor);
		expect(editor.world.session.undo.undoStack.length).toBe(steps + 1);
		const named = editor.routes.find(({ id }) => id === road)?.entityId;
		expect(named).toBeDefined();
		expect(editor.routeListing(road)).toMatchObject({ title: "The King's Road", named: true });
		expect(editor.nounOfEntity(editor.entity(named) ?? ({} as never))).toBe('road');
		await expect.element(roads.getByRole('button', { name: /^The King's Road/ })).toBeVisible();
		// A road's name is not listed again with the names: it heads its road's row.
		expect(
			page
				.getByRole('heading', { level: 3 })
				.elements()
				.map((h) => h.textContent?.trim()),
		).toEqual(['Settlements', 'Routes']);
		await button("Rename The King's Road").click();
		expect(editor.naming).toEqual({ entityId: named });
		editor.commitName('Old Road');
		await derived(editor);
		expect(editor.routeListing(road)?.title).toBe('Old Road');
		// Typing none takes the name off: the road stays, told by where it leads again.
		editor.rename(named);
		editor.commitName('   ');
		await derived(editor);
		expect(editor.routes.map(({ id }) => id)).toEqual([road]);
		expect(editor.routes[0]).not.toHaveProperty('entityId');
		expect(editor.entity(named)).toBeUndefined();
		expect(editor.routeListing(road)).toMatchObject({ title: 'Holt to Wick', named: false });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	// Regression: a road's first name was typed at the middle point of the stroke it was drawn
	// with, where the road need not run: its way rounds the corners of its stroke.
	it('types a road’s first name on the road, halfway along it as it is drawn', async () => {
		const editor = await world();
		const CORNER = { x: (WEST.x + EAST.x) / 2, y: WEST.y - (EAST.x - WEST.x) / 2 };
		const road = await drawn(editor, [WEST, CORNER, EAST], true);
		const line = groundOf(editor, road);
		// The stroke's middle point is its corner, and the road passes that by.
		const passedBy = awayFrom(line, CORNER);
		expect(passedBy).toBeGreaterThan(0);
		editor.renameRoute(road);
		const at = editor.namingAt;
		if (!at) throw new Error('a road being named has a place its name is typed at');
		expect(awayFrom(line, at)).toBeLessThan(passedBy / 10);
		// Halfway: as far from one end of the line as from the other, as the line runs.
		const lengthTo = (to: number) => {
			let length = 0;
			for (let k = 0; k < to; k++) length += apart(line[k] ?? at, line[k + 1] ?? at);
			return length;
		};
		const nearest = line.reduce(
			(best, point, k) => (apart(point, at) < apart(line[best] ?? point, at) ? k : best),
			0,
		);
		const whole = lengthTo(line.length - 1);
		expect(Math.abs(lengthTo(nearest) - whole / 2)).toBeLessThan(whole / 20);
	});

	// Regression: a road whose first name was being typed could leave the map, or be named, by
	// an undo or another's hand, and the typing stayed for it: giving the name then threw.
	it('lets go of a first name being typed once the road is gone, and renames the name a road has got meanwhile', async () => {
		const editor = await world();
		await settle(editor, 'Holt', WEST);
		await settle(editor, 'Wick', EAST, 'town');
		const road = await drawn(editor, [WEST, EAST]);
		editor.renameRoute(road);
		expect(editor.naming).toEqual({ route: road });
		editor.undo();
		expect(editor.routes).toEqual([]);
		expect(editor.naming).toBeUndefined();
		expect(() => editor.commitName('The King’s Road')).not.toThrow();
		editor.redo();
		editor.renameRoute(road);
		expect(editor.naming).toEqual({ route: road });
		nameRoute(editor.world.session, { featureId: road, entityId: 'e_salt_way', name: 'Salt Way' });
		expect(editor.naming).toEqual({ entityId: 'e_salt_way' });
		expect(() => editor.commitName('Old Road')).not.toThrow();
		expect(editor.entity('e_salt_way')?.name).toBe('Old Road');
	});

	it('lists roads where the world is only viewed, to select, with nothing to remove them by', async () => {
		const editor = await world();
		const road = await drawn(editor, [WEST, EAST]);
		editor.stage = 'view';
		render(EditorPart, { component: OutlinePanel, editor });
		const roads = region('Routes');
		const row = roads.getByRole('button', { name: /^Road/ });
		await expect.element(row).not.toHaveAttribute('aria-keyshortcuts');
		expect(roads.getByRole('button').elements()).toHaveLength(1);
		await row.click();
		expect(editor.selectedRouteId).toBe(road);
		await userEvent.keyboard('{Delete}');
		expect(editor.routes.map(({ id }) => id)).toEqual([road]);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('draws a road with the pointer, saying what it would run from and to beside what the brush touches', async () => {
		const { editor, holt, wick } = await shown();
		const from = editor.screenOf(WEST);
		const to = editor.screenOf(EAST);
		pointer('pointermove', { x: from.x + 1, y: from.y });
		pointer('pointermove', from);
		await expect.poll(() => cue()).toBe('Road from Holt');
		// The brush is shown where the pointer is: the canvas hides its own cursor.
		expect(getComputedStyle(canvas().element()).cursor).toBe('none');
		pointer('pointerdown', from);
		expect(editor.drawingRoute).toBe(true);
		pointer('pointermove', { x: (from.x + to.x) / 2, y: from.y - 40 });
		await expect.poll(() => cue()).toBeUndefined();
		pointer('pointermove', to);
		await expect.poll(() => cue()).toBe('Road to Wick');
		pointer('pointerup', to);
		expect(editor.drawingRoute).toBe(false);
		expect(editor.routes).toHaveLength(1);
		expect(editor.routes[0]).toMatchObject({ from: { point: holt }, to: { point: wick } });
		await derived(editor);
		// With the key that leaves an end free held, the brush says nothing of the settlement.
		pointer('pointermove', { x: from.x + 1, y: from.y }, true);
		pointer('pointermove', from, true);
		await expect.poll(() => cue()).toBeUndefined();
		// A stroke given up draws nothing.
		pointer('pointerdown', from);
		pointer('pointermove', to);
		pointer('pointercancel', to);
		expect(editor.drawingRoute).toBe(false);
		expect(editor.routes).toHaveLength(1);
	});

	it('says of a road under the pointer what it runs between, what it is and how long, with the tool that selects', async () => {
		const { editor } = await shown();
		const road = await drawn(editor, [WEST, EAST]);
		editor.tool = 'select';
		const on = editor.screenOf(along(editor, road));
		pointer('pointermove', { x: on.x + 1, y: on.y });
		pointer('pointermove', on);
		const length = formatDistance(editor.routeListing(road)?.lengthM ?? 0, editor.units);
		await expect.poll(() => cue()).toBe(`Holt to Wick, road, ${length}`);
		pointer('pointerdown', on);
		pointer('pointerup', on);
		await expect.poll(() => editor.selectedRouteId).toBe(road);
		// Delete on the map removes what is selected: the road.
		(canvas().element() as HTMLElement).focus();
		await userEvent.keyboard('{Delete}');
		await expect.poll(() => editor.routes).toEqual([]);
		expect(editor.entities.map(({ name }) => name).sort()).toEqual(['Holt', 'Wick']);
	});

	it('draws a road by keyboard: Enter begins it where the pointer is, the arrows take it along, Enter ends it', async () => {
		const { editor } = await shown();
		(canvas().element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => keyPointer()).not.toBeNull();
		await userEvent.keyboard('{Enter}');
		expect(editor.drawingRoute).toBe(true);
		await userEvent.keyboard('{Shift>}{ArrowRight}{ArrowDown}{/Shift}');
		// The band follows the keyboard's pointer as it follows the mouse.
		expect(editor.trailRings).toHaveLength(1);
		await userEvent.keyboard('{Enter}');
		expect(editor.drawingRoute).toBe(false);
		await expect.poll(() => editor.routes).toHaveLength(1);
		const [from, to] = endsOf(editor.routes[0]?.path ?? new Float64Array());
		expect(apart(from, to) * editor.pixelsPerMeter).toBeGreaterThan(ROUTE_MIN_PX);
		await derived(editor);
		expect((await axe.run(document.body)).violations).toEqual([]);
		// Begun again and given up by Escape's doing, nothing more is drawn.
		await userEvent.keyboard('{Enter}{ArrowLeft}');
		expect(editor.drawingRoute).toBe(true);
		editor.cancelStroke();
		await userEvent.keyboard('{ArrowLeft}');
		expect(editor.drawingRoute).toBe(false);
		expect(editor.routes).toHaveLength(1);
	});

	it('gives up a road the keyboard was drawing when the mouse takes over, or the map loses the keyboard', async () => {
		const { editor } = await shown();
		const host = canvas().element() as HTMLElement;
		host.focus();
		await userEvent.keyboard('{ArrowRight}{Enter}{ArrowRight}');
		expect(editor.drawingRoute).toBe(true);
		pointer('pointermove', { x: 300, y: 300 });
		expect(editor.drawingRoute).toBe(false);
		await userEvent.keyboard('{ArrowRight}{Enter}{ArrowRight}');
		expect(editor.drawingRoute).toBe(true);
		host.blur();
		expect(editor.drawingRoute).toBe(false);
		expect(editor.routes).toEqual([]);
	});

	const handles = () => page.getByRole('button', { name: /^Bend \d+ of \d+$/ });

	it('puts a bend in the selected road where its line is dragged to, which its way then passes, one undo step', async () => {
		const { editor } = await shown();
		const road = await drawn(editor, [WEST, EAST]);
		editor.tool = 'select';
		editor.selectRoute(road);
		const on = editor.screenOf(along(editor, road));
		const to = { x: on.x, y: on.y - 120 };
		pointer('pointermove', on);
		await expect.poll(() => getComputedStyle(canvas().element()).cursor).toBe('grab');
		pointer('pointerdown', on);
		pointer('pointermove', { x: on.x, y: on.y - 60 });
		await expect.element(handles().first()).not.toBeInTheDocument();
		expect(editor.bends.bends).toHaveLength(1);
		pointer('pointermove', to);
		pointer('pointerup', to);
		await derived(editor);
		const [bend] = editor.bends.bends;
		if (!bend) throw new Error('no bend was put');
		expect(routeOf(editor, road).vias).toHaveLength(2);
		// A rounded corner passes its bend no farther off than its curve's reach.
		expect(Math.min(...groundOf(editor, road).map((point) => apart(point, bend)))).toBeLessThan(
			routeGenerator.roundMm * METERS_PER_MM,
		);
		await expect.poll(() => handles().elements().length).toBe(1);
		editor.world.session.undo.undo();
		await derived(editor);
		expect(routeOf(editor, road).vias).toBeUndefined();
		await expect.poll(() => handles().elements().length).toBe(0);
	});

	it('moves a bend by its handle, with the arrow keys, and takes it off with Delete', async () => {
		const { editor } = await shown();
		const road = await drawn(editor, [WEST, EAST]);
		editor.tool = 'select';
		editor.selectRoute(road);
		editor.bends.start(undefined, along(editor, road));
		editor.bends.drop({ x: 0, y: -60_000 });
		await derived(editor);
		const handle = handles().first();
		await expect.element(handle).toBeVisible();
		const before = editor.bends.bends[0];
		(handle.element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowUp}');
		const moved = editor.bends.bends[0];
		expect(moved?.y).toBeLessThan(before?.y ?? 0);
		expect(moved?.x).toBe(before?.x);
		const box = handle.element().getBoundingClientRect();
		const { left, top } = canvas().element().getBoundingClientRect();
		const from = { x: box.left + box.width / 2 - left, y: box.top + box.height / 2 - top };
		const grab = (type: string, at: Point) =>
			handle.element().dispatchEvent(
				new PointerEvent(type, {
					pointerId: 1,
					button: 0,
					bubbles: true,
					clientX: left + at.x,
					clientY: top + at.y,
				}),
			);
		grab('pointerdown', from);
		grab('pointermove', { x: from.x + 80, y: from.y });
		grab('pointerup', { x: from.x + 80, y: from.y });
		expect(editor.bends.bends[0]?.x).toBeGreaterThan(moved?.x ?? 0);
		(handles().first().element() as HTMLElement).focus();
		await userEvent.keyboard('{Delete}');
		expect(routeOf(editor, road).vias).toBeUndefined();
		// Delete on a bend takes the bend off, never the road.
		expect(editor.routes.map(({ id }) => id)).toEqual([road]);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('takes a bend off with a double click on its handle, one undo step, where a click changes nothing', async () => {
		const { editor } = await shown();
		const road = await drawn(editor, [WEST, EAST]);
		editor.tool = 'select';
		editor.selectRoute(road);
		editor.bends.start(undefined, along(editor, road));
		editor.bends.drop({ x: 0, y: -60_000 });
		await derived(editor);
		const handle = handles().first();
		await expect.element(handle).toBeVisible();
		const vias = routeOf(editor, road).vias;
		const steps = editor.world.session.undo.undoStack.length;
		// Pressed off its middle, wavering less than a click may, it is let go where it was.
		const box = handle.element().getBoundingClientRect();
		const OFF_PX = 4;
		const WAVER_PX = 2;
		const press = (type: string, dx: number) =>
			handle.element().dispatchEvent(
				new PointerEvent(type, {
					pointerId: 1,
					button: 0,
					bubbles: true,
					clientX: box.left + box.width / 2 + OFF_PX + dx,
					clientY: box.top + box.height / 2,
				}),
			);
		press('pointerdown', 0);
		press('pointermove', WAVER_PX);
		press('pointerup', WAVER_PX);
		expect(routeOf(editor, road).vias).toEqual(vias);
		expect(editor.world.session.undo.undoStack.length).toBe(steps);
		await userEvent.dblClick(handle);
		expect(routeOf(editor, road).vias).toBeUndefined();
		expect(editor.world.session.undo.undoStack.length).toBe(steps + 1);
		editor.world.session.undo.undo();
		expect(routeOf(editor, road).vias).toEqual(vias);
	});

	// Regression: a press on a handle left the keyboard on the map, so Delete after a click on
	// a bend took the whole road off.
	it('gives a bend’s handle the keyboard when it is pressed, so Delete then takes that bend off and not the road', async () => {
		const { editor } = await shown();
		const road = await drawn(editor, [WEST, EAST]);
		editor.tool = 'select';
		editor.selectRoute(road);
		editor.bends.start(undefined, along(editor, road));
		editor.bends.drop({ x: 0, y: -60_000 });
		await derived(editor);
		const handle = handles().first();
		await expect.element(handle).toBeVisible();
		// The keyboard is on the map, as after the click that selected the road.
		(canvas().element() as HTMLElement).focus();
		await userEvent.click(handle);
		await expect.element(handle).toHaveFocus();
		await userEvent.keyboard('{Delete}');
		expect(routeOf(editor, road).vias).toBeUndefined();
		expect(editor.routes.map(({ id }) => id)).toEqual([road]);
		// With no bend left to take the keyboard, it goes back to the map.
		await expect.poll(() => document.activeElement).toBe(canvas().element());
	});

	it('puts no bend in a road that is not selected: a drag there moves the map', async () => {
		const { editor } = await shown();
		const road = await drawn(editor, [WEST, EAST]);
		editor.tool = 'select';
		const on = editor.screenOf(along(editor, road));
		const view = editor.view;
		pointer('pointerdown', on);
		pointer('pointermove', { x: on.x, y: on.y - 120 });
		pointer('pointerup', { x: on.x, y: on.y - 120 });
		expect(routeOf(editor, road).vias).toBeUndefined();
		expect(editor.view).not.toEqual(view);
		expect(editor.bendAt(editor.pageOf(along(editor, road)))).toBeUndefined();
	});

	it.each([
		['an Apple keyboard', 'MacIntel', 'Option'],
		['any other keyboard', 'Win32', 'Alt'],
	])(
		'tells assistive technology what the keys do with the tool in hand, on %s',
		async (_, platform, called) => {
			vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
			await shown();
			const hint = (
				document.getElementById(canvas().element().getAttribute('aria-describedby') ?? '')
					?.textContent ?? ''
			).replace(/\s+/g, ' ');
			expect(hint).toContain('Enter begins a route where the pointer is');
			expect(hint).toContain('Enter again ends it there');
			expect(hint).toContain(`${called} with Enter leaves that end free.`);
		},
	);
});
