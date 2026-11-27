// The app's own styles: where a name stands beside its mark, and what takes a click, is CSS.
import '../../routes/layout.css';
import { placePoint } from '@map/doc';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { heldEngine, immediateEngine, testWorld } from '../testing/test-world';
import { MAX_MAGNIFICATION, MOST_MARK_TAGS, POINT_SNAP_REACH_PX, POINT_TAG_GAP_PX } from './config';
import { Editor } from './editor.svelte';
import MapCanvas from './map-canvas.svelte';
import OutlinePanel from './outline-panel.svelte';
import { AREA_OPTION_KEYS } from './shortcuts';
import { stageById } from './stages';
import ToolOptions from './tool-options.svelte';
import { toolById, toolLabel, toolsOf } from './tools';
import { type Point, panBy } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const SETTLEMENT = toolById('point');
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const INLAND = { x: 40_000, y: -60_000 };
const ELSEWHERE = { x: -120_000, y: 90_000 };
const OPEN_SEA = { x: 2_500_000, y: 0 };
const BEYOND_THE_WORLD = { x: 5_000_000, y: 0 };
/** Close enough that a mark is many pixels across, and a snap's reach a few kilometers. */
const MAGNIFICATION = 8;
/** Where a mark stands is said in whole coordinate units: two places a unit apart are one. */
const UNIT_M = 10;
/**
 * A tag stands on a whole pixel, and all the tags are moved together by whole pixels: each is
 * within this of where its name belongs.
 */
const TAG_WITHIN_PX = 1;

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

/** A land in the stage where settlements are put, with the tool that puts them in hand. */
async function world({ rain = false, engine = immediateEngine } = {}): Promise<Editor> {
	const editor = new Editor(testWorld(), engine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	if (!rain) editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.tool = 'point';
	await derived(editor);
	editor.view = { ...editor.view, magnification: MAGNIFICATION };
	return editor;
}

const waiting = (editor: Editor) =>
	editor.naming && 'point' in editor.naming ? editor.naming.point : undefined;
const click = (editor: Editor, ground: Point, free = false) =>
	editor.putPointAt(editor.pageOf(ground), free);

/** Puts a settlement of the class chosen and names it; gives the id it is named by. */
async function put(editor: Editor, at: Point, name: string, free = false): Promise<string> {
	await click(editor, at, free);
	editor.commitName(name);
	await derived(editor);
	const id = editor.selectedId;
	if (!id) throw new Error(`Nothing was named ${name}`);
	return id;
}

/** A point of the water of the river nearest the land's middle. */
async function onTheRiver(editor: Editor): Promise<Point> {
	const [river] = await immediateEngine.pick(editor.world.summary.id, 0, 0, {
		reachM: LAND_HALF_M,
		stepM: 10_000,
		only: 'watercourse',
	});
	if (!river) throw new Error('the land has no river');
	return { x: river.x, y: river.y };
}

const markOf = (editor: Editor, id: string) =>
	editor.scene?.marks?.find(({ provenance }) => provenance[0] === id);
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

describe('the Settlement tool', () => {
	it('belongs to Places, is called what the pack calls it, and does nothing where the world is only viewed', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		expect(toolsOf('places', editor.content).map(({ id }) => id)).toContain('point');
		expect(toolsOf('terrain').map(({ id }) => id)).not.toContain('point');
		expect(toolsOf('view').map(({ id }) => id)).not.toContain('point');
		expect(toolLabel(SETTLEMENT, editor.content)).toBe(editor.content.points.label);
		expect(SETTLEMENT.shortcut).toBe('s');
		editor.tool = 'point';
		expect([editor.stage, editor.tool]).toEqual(['places', 'point']);
		editor.stage = 'view';
		editor.tool = 'point';
		expect([editor.stage, editor.tool]).toEqual(['view', 'select']);
		expect(stageById('places').hint).toMatch(/settlement/);
	});

	it('offers what the pack has to put on the map, the first chosen, and takes another by its number', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		const labels = editor.content.points.classes.map(({ label }) => label);
		expect(labels).toEqual(['Village', 'Town', 'City', 'Capital', 'Landmark']);
		expect(editor.toolOptions(SETTLEMENT)).toEqual(
			labels.map((label, index) => ({ label, chosen: index === 0 })),
		);
		editor.chooseToolOption(SETTLEMENT, 2);
		expect(editor.pointClass?.id).toBe('city');
		expect(editor.toolOptions(SETTLEMENT).map(({ chosen }) => chosen)).toEqual([
			false,
			false,
			true,
			false,
			false,
		]);
		editor.chooseToolOption(SETTLEMENT, labels.length);
		expect(editor.pointClass?.id).toBe('city');
	});
});

describe('putting a settlement on the map', () => {
	it('shows what a click would put before it is put: here, and nothing beyond the world', async () => {
		const editor = await world();
		editor.aimPoint(editor.pageOf(INLAND));
		await expect.poll(() => editor.pointGhost?.classId).toBe('village');
		expect(editor.pointGhost).toMatchObject({ at: INLAND, stand: INLAND });
		expect(editor.pointGhost?.on).toBeUndefined();
		expect(editor.ghostMarks).toHaveLength(1);
		expect(editor.ghostMarks[0]?.snapped).toBe(false);
		editor.aimPoint(BEYOND_THE_WORLD);
		await expect.poll(() => editor.pointGhost).toBeUndefined();
		editor.aimPoint(editor.pageOf(INLAND));
		await expect.poll(() => editor.pointGhost).toBeDefined();
		editor.aimPoint(undefined);
		expect(editor.pointGhost).toBeUndefined();
		expect(editor.ghostMarks).toEqual([]);
	});

	it('goes on showing what a click would put while the world changes under a resting pointer', async () => {
		const editor = await world();
		editor.aimPoint(editor.pageOf(INLAND));
		await expect.poll(() => editor.pointGhost?.classId).toBe('village');
		// Any change to the world, here a stroke far off, leaves it where the pointer rests.
		editor.paint(LAND, [square(OPEN_SEA, CORRIDOR_M)], CORRIDOR_M);
		expect(editor.pointGhost).toMatchObject({ at: INLAND });
		await derived(editor);
		expect(editor.pointGhost).toMatchObject({ at: INLAND });
		expect(editor.ghostMarks).toHaveLength(1);
	});

	it('shows again where a click would put it once the map under a resting pointer is another', async () => {
		const editor = await world({ rain: true });
		const river = await onTheRiver(editor);
		const beside = { x: river.x, y: river.y + POINT_SNAP_REACH_PX / editor.pixelsPerMeter / 2 };
		const resting = editor.pageOf(beside);
		editor.aimPoint(resting);
		await expect.poll(() => editor.pointGhost?.on).toBe('course');
		// No rain, no river: a click there would now put it on the ground under the pointer.
		editor.setSetting('weather.rain', 0);
		await derived(editor);
		await expect.poll(() => editor.pointGhost && editor.pointGhost.on === undefined).toBe(true);
		const under = editor.groundPoint(resting);
		expect(apart(editor.pointGhost?.stand ?? OPEN_SEA, under)).toBeLessThan(UNIT_M);
	});

	it('holds what was put until it has a name: nothing is in the world before', async () => {
		const editor = await world();
		const { revision, canUndo } = editor;
		await click(editor, INLAND);
		expect(waiting(editor)).toMatchObject({ kind: 'settlement', classId: 'village', at: INLAND });
		expect(editor.namingAt).toEqual(INLAND);
		expect(editor.entities).toEqual([]);
		expect(editor.points).toEqual([]);
		expect(editor.revision).toBe(revision);
		expect(editor.canUndo).toBe(canUndo);
		// It shows where it would stand while it waits.
		expect(editor.ghostMarks).toHaveLength(1);
	});

	it('makes it with its name as one undo step, selects it, and stands its name beside it at once', async () => {
		const editor = await world();
		const undoable = editor.world.session.undo.undoStack.length;
		await click(editor, INLAND);
		editor.commitName('  Holt ');
		expect(editor.naming).toBeUndefined();
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable + 1);
		expect(editor.points).toEqual([
			{ id: editor.selectedId, kind: 'settlement', classId: 'village', ...INLAND },
		]);
		const [holt] = editor.entities;
		expect(holt).toMatchObject({ type: 'settlement', name: 'Holt' });
		// Before the map shows it, its name and its mark are where they will be.
		expect(editor.standing(holt as NonNullable<typeof holt>)).toMatchObject(INLAND);
		expect(editor.ghostMarks).toHaveLength(1);
		await derived(editor);
		expect(editor.ghostMarks).toEqual([]);
		expect(markOf(editor, holt?.id ?? '')).toMatchObject(INLAND);
		expect(editor.nounOfEntity(holt as NonNullable<typeof holt>)).toBe('village');
		editor.undo();
		expect(editor.entities).toEqual([]);
		expect(editor.points).toEqual([]);
		expect(editor.selectedId).toBeUndefined();
		await derived(editor);
		expect(editor.scene?.marks ?? []).toEqual([]);
	});

	it('puts what waits for its name somewhere else at another click, and gives it up on Escape or another tool', async () => {
		const editor = await world();
		await click(editor, INLAND);
		const first = waiting(editor)?.entityId;
		// Nothing typed: leaving the field keeps it waiting, and the next click moves it.
		editor.commitName('');
		expect(waiting(editor)?.entityId).toBe(first);
		await click(editor, ELSEWHERE);
		expect(waiting(editor)).toMatchObject({ entityId: first, at: ELSEWHERE });
		editor.cancelNaming();
		expect(editor.naming).toBeUndefined();
		expect(editor.ghostMarks).toEqual([]);
		await click(editor, INLAND);
		editor.tool = 'select';
		expect(editor.naming).toBeUndefined();
		expect(editor.entities).toEqual([]);
	});

	it('puts what is chosen: one that waits becomes what is chosen next, a site as much as a settlement', async () => {
		const editor = await world();
		await click(editor, INLAND);
		editor.chooseToolOption(SETTLEMENT, 3);
		expect(waiting(editor)).toMatchObject({ kind: 'settlement', classId: 'capital' });
		editor.chooseToolOption(SETTLEMENT, 4);
		expect(waiting(editor)).toMatchObject({ kind: 'site', classId: 'landmark' });
		editor.commitName('The Old Oak');
		await derived(editor);
		const [oak] = editor.entities;
		expect(oak).toMatchObject({ type: 'site', name: 'The Old Oak' });
		expect(editor.nounOfEntity(oak as NonNullable<typeof oak>)).toBe('landmark');
		// The next one put is what is still chosen.
		const next = await put(editor, ELSEWHERE, 'The Stones');
		expect(editor.points.find(({ id }) => id === next)?.classId).toBe('landmark');
	});

	it('puts nothing while the world is only viewed, and nothing beyond its edge', async () => {
		const editor = await world();
		await click(editor, BEYOND_THE_WORLD);
		expect(editor.naming).toBeUndefined();
		editor.stage = 'view';
		await click(editor, INLAND);
		expect(editor.naming).toBeUndefined();
		editor.aimPoint(editor.pageOf(INLAND));
		await derived(editor);
		expect(editor.pointGhost).toBeUndefined();
	});

	it('may stand on the sea: it is put where it is clicked, land or not', async () => {
		const editor = await world();
		const id = await put(editor, OPEN_SEA, 'Atoll', true);
		expect(markOf(editor, id)).toMatchObject(OPEN_SEA);
	});
});

describe('a settlement by a river or a shore', () => {
	it('stands on the river it is put near, as shown before the click, and exactly where clicked with Alt', async () => {
		const editor = await world({ rain: true });
		const river = await onTheRiver(editor);
		const reachM = POINT_SNAP_REACH_PX / editor.pixelsPerMeter;
		const beside = { x: river.x, y: river.y + reachM / 2 };
		editor.aimPoint(editor.pageOf(beside));
		await expect.poll(() => editor.pointGhost?.on).toBe('course');
		const shown = editor.pointGhost;
		expect(apart(shown?.stand ?? beside, beside)).toBeLessThanOrEqual(reachM);
		expect(editor.ghostMarks[0]?.snapped).toBe(true);
		// Put freely, it stands where it was clicked, and holds on to nothing.
		editor.aimPoint(editor.pageOf(beside), true);
		await expect.poll(() => editor.pointGhost?.on).toBeUndefined();
		expect(apart(editor.pointGhost?.stand ?? river, beside)).toBeLessThan(UNIT_M);
		// What was shown is what is put: the map stands it on the very point.
		const id = await put(editor, beside, 'Riverton');
		expect(editor.points.find((point) => point.id === id)?.anchor).toBe('course');
		expect(apart(markOf(editor, id) ?? beside, shown?.stand ?? beside)).toBeLessThan(UNIT_M);
		expect(editor.places.get(id)?.on).toBe('course');
		const free = await put(editor, { x: beside.x, y: beside.y + reachM * 4 }, 'Inland', true);
		expect(editor.points.find((point) => point.id === free)).not.toHaveProperty('anchor');
	});

	it('stands on the shore it is put near, just inland of the water', async () => {
		const editor = await world();
		// The coast wanders from where it was painted: the engine says where it is.
		const shore = await immediateEngine.stand(
			editor.world.summary.id,
			{ x: LAND_HALF_M, y: 0 },
			CORRIDOR_M * 4,
		);
		expect(shore.on).toBe('coast');
		const id = await put(editor, shore, 'Port');
		expect(editor.points.find((point) => point.id === id)?.anchor).toBe('coast');
		const mark = markOf(editor, id);
		expect(apart(mark ?? OPEN_SEA, shore)).toBeLessThan(
			POINT_SNAP_REACH_PX / editor.pixelsPerMeter,
		);
		const [under] = await immediateEngine.pick(
			editor.world.summary.id,
			mark?.x ?? 0,
			mark?.y ?? 0,
			{
				reachM: 0,
				stepM: 10_000,
				only: 'landmass',
			},
		);
		expect(under?.thing.type).toBe('landmass');
	});

	it('keeps its name on the river while a map of the world before it lands', async () => {
		const held = heldEngine();
		const editor = await world({ rain: true, engine: held.engine });
		const river = await onTheRiver(editor);
		const beside = { x: river.x, y: river.y + POINT_SNAP_REACH_PX / editor.pixelsPerMeter / 2 };
		// A change far off is still on its way to the map when the settlement is named.
		held.hold();
		editor.paint(LAND, [square(OPEN_SEA, CORRIDOR_M)], CORRIDOR_M);
		const before = editor.revision;
		await click(editor, beside);
		const stand = { ...(waiting(editor)?.stand ?? OPEN_SEA) };
		expect(apart(stand, beside)).toBeGreaterThan(UNIT_M);
		editor.commitName('Riverton');
		const [riverton] = editor.entities;
		if (!riverton) throw new Error('nothing was named Riverton');
		expect(apart(editor.standing(riverton), stand)).toBeLessThan(UNIT_M);
		// The map of the world before Riverton says nothing of it: its name stays where it will stand.
		held.next();
		await expect.poll(() => editor.sceneRevision).toBe(before);
		expect(apart(editor.standing(riverton), stand)).toBeLessThan(UNIT_M);
		held.free();
		await derived(editor);
		expect(apart(editor.standing(riverton), stand)).toBeLessThan(UNIT_M);
		expect(editor.places.get(riverton.id)?.on).toBe('course');
	});

	it('goes where its river goes: with the river gone it stands where it was put, and takes it up again', async () => {
		const editor = await world({ rain: true });
		const river = await onTheRiver(editor);
		const id = await put(editor, river, 'Riverton');
		expect(editor.places.get(id)?.on).toBe('course');
		const stood = { ...(markOf(editor, id) ?? river) };
		// No rain, no rivers: the town holds on to nothing, where it was put.
		editor.setSetting('weather.rain', 0);
		await derived(editor);
		expect(editor.places.get(id)?.on).toBeUndefined();
		expect(apart(markOf(editor, id) ?? OPEN_SEA, river)).toBeLessThan(UNIT_M);
		editor.undo();
		await derived(editor);
		expect(editor.places.get(id)?.on).toBe('course');
		expect(apart(markOf(editor, id) ?? OPEN_SEA, stood)).toBeLessThan(UNIT_M);
	});
});

describe('settlements on the map', () => {
	it('are selected by a click on their mark, with the tool that puts them or the one that selects', async () => {
		const editor = await world();
		const holt = await put(editor, INLAND, 'Holt');
		const other = await put(editor, ELSEWHERE, 'Wick');
		expect(editor.selectedId).toBe(other);
		// A click on a mark puts nothing there: it selects what is there.
		await click(editor, INLAND);
		expect(editor.selectedId).toBe(holt);
		expect(editor.naming).toBeUndefined();
		expect(editor.points).toHaveLength(2);
		editor.tool = 'select';
		await editor.clickAt(editor.pageOf(ELSEWHERE));
		expect(editor.selectedId).toBe(other);
		// A second click goes to what lies under it: the land, which has no name yet.
		await editor.clickAt(editor.pageOf(ELSEWHERE));
		expect(editor.selectedId).toBeUndefined();
		expect(editor.naming && 'candidates' in editor.naming).toBe(true);
	});

	it('say their name and what they are to a pointer, and are ringed where they are drawn', async () => {
		const editor = await world();
		const holt = await put(editor, INLAND, 'Holt');
		editor.select(undefined);
		editor.tool = 'select';
		editor.pointAt(editor.pageOf(INLAND));
		await expect.poll(() => editor.pointed?.found[0]?.entityId).toBe(holt);
		expect(editor.pointed?.found[0]?.thing).toEqual({ type: 'settlement', classId: 'village' });
		const [ring] = editor.outlines;
		expect(ring?.chosen).toBe(false);
		// The ring lies round the mark: every point of it the same way off.
		const [points] = ring?.rings ?? [];
		const mark = editor.pageOf(INLAND);
		const radii = Array.from({ length: (points?.length ?? 0) / 2 }, (_, k) =>
			apart({ x: points?.[k * 2] ?? 0, y: points?.[k * 2 + 1] ?? 0 }, mark),
		);
		expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(1);
		expect(Math.min(...radii)).toBeGreaterThan(editor.shapesReachM('village'));
		editor.select(holt);
		await editor.outlineSelected();
		expect(editor.outlines.at(-1)?.chosen).toBe(true);
	});

	it('are moved by dragging, on to the river or the shore they are let go near: one undo step', async () => {
		const editor = await world();
		const holt = await put(editor, INLAND, 'Holt');
		const undoable = editor.world.session.undo.undoStack.length;
		editor.startMoving(holt);
		expect(editor.movingId).toBe(holt);
		editor.aimPoint(editor.pageOf(ELSEWHERE));
		await expect.poll(() => editor.pointGhost?.moving).toBe(holt);
		expect(editor.pointGhost).toMatchObject({ classId: 'village', at: ELSEWHERE });
		await editor.dropMoving(editor.pageOf(ELSEWHERE));
		expect(editor.movingId).toBeUndefined();
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable + 1);
		expect(editor.points[0]).toMatchObject(ELSEWHERE);
		expect(editor.selectedId).toBe(holt);
		await derived(editor);
		expect(markOf(editor, holt)).toMatchObject(ELSEWHERE);
		editor.undo();
		await derived(editor);
		expect(markOf(editor, holt)).toMatchObject(INLAND);
		// Given up, it stays where it was.
		editor.startMoving(holt);
		editor.aimPoint(editor.pageOf(ELSEWHERE));
		editor.cancelMoving();
		expect(editor.movingId).toBeUndefined();
		expect(editor.pointGhost).toBeUndefined();
		expect(editor.points[0]).toMatchObject(INLAND);
	});

	it('are renamed and removed as any name is, their mark going with their name', async () => {
		const editor = await world();
		const holt = await put(editor, INLAND, 'Holt');
		editor.rename(holt);
		editor.commitName('Holt-on-Wye');
		expect(editor.entity(holt)?.name).toBe('Holt-on-Wye');
		editor.removeName(holt);
		expect(editor.points).toEqual([]);
		await derived(editor);
		expect(editor.scene?.marks ?? []).toEqual([]);
		editor.undo();
		await derived(editor);
		expect(markOf(editor, holt)).toMatchObject(INLAND);
		expect(editor.entity(holt)?.name).toBe('Holt-on-Wye');
		expect(editor.unplaced).toEqual([]);
	});

	it('are selected where the world is only viewed, and neither put, moved nor removed', async () => {
		const editor = await world();
		const holt = await put(editor, INLAND, 'Holt');
		editor.stage = 'view';
		editor.select(undefined);
		await editor.clickAt(editor.pageOf(INLAND));
		expect(editor.selectedId).toBe(holt);
		const before = editor.revision;
		editor.startMoving(holt);
		expect(editor.movingId).toBeUndefined();
		await editor.dropMoving(editor.pageOf(ELSEWHERE));
		editor.removeName(holt);
		editor.rename(holt);
		expect(editor.naming).toBeUndefined();
		expect(editor.revision).toBe(before);
		expect(editor.points[0]).toMatchObject(INLAND);
	});
});

describe('settlements in the editor’s parts', () => {
	afterEach(() => vi.restoreAllMocks());

	const option = (name: string) => page.getByRole('radio', { name });
	const canvas = () => page.getByRole('application', { name: 'Map canvas' });
	const field = (name: string) => page.getByRole('textbox', { name, exact: true });
	const tag = (name: string) =>
		page.getByRole('button', { name, exact: true, includeHidden: true });
	const cue = () => document.querySelector('[data-slot="point-cue"]')?.textContent?.trim();

	/** The canvas with a land on it, the tool in hand and a point of the land in its middle. */
	async function shown(center: Point = INLAND, engine = immediateEngine): Promise<Editor> {
		const editor = await world({ engine });
		const middle = editor.pageOf(center);
		editor.view = { centerX: middle.x, centerY: middle.y, magnification: MAGNIFICATION };
		render(MapCanvas, { editor, spaceHeld: false });
		const host = canvas().element().getBoundingClientRect();
		await expect.poll(() => editor.viewport.widthPx).toBe(host.width);
		return editor;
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

	it('lists what there is to put in the options bar, each with its number key', async () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.tool = 'point';
		render(EditorPart, { component: ToolOptions, editor });
		await expect.element(page.getByRole('group', { name: 'What to put on the map' })).toBeVisible();
		for (const [index, { label }] of editor.content.points.classes.entries()) {
			await expect
				.element(option(label))
				.toHaveAttribute('aria-keyshortcuts', AREA_OPTION_KEYS[index]);
		}
		await expect.element(option('Village')).toBeChecked();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await option('City').click();
		expect(editor.pointClass?.id).toBe('city');
		await expect.element(option('City')).toBeChecked();
		// Off the bar again: a pointer left on it holds a tooltip open over the tests that follow.
		await option('City').unhover();
	});

	it('lists settlements and sites in the outline, each as what it is', async () => {
		const editor = await world();
		await put(editor, INLAND, 'Holt');
		editor.chooseToolOption(SETTLEMENT, 4);
		await put(editor, ELSEWHERE, 'The Old Oak');
		render(EditorPart, { component: OutlinePanel, editor });
		const group = (name: string) => page.getByRole('region', { name });
		await expect.element(group('Settlements').getByText('Holt')).toBeVisible();
		await expect.element(group('Settlements').getByText('Village')).toBeVisible();
		await expect.element(group('Sites').getByText('The Old Oak')).toBeVisible();
		await expect.element(group('Sites').getByText('Landmark')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Unplaced' })).not.toBeInTheDocument();
		expect((await axe.run(document.body)).violations).toEqual([]);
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
			expect(hint).toContain(
				'Enter puts what is chosen there, on the river or the shore beside it',
			);
			expect(hint).toContain(`${called} with Enter puts it exactly there.`);
		},
	);

	it('puts one by keyboard: the arrows move a pointer, Enter puts it, and its name is typed beside it', async () => {
		const editor = await shown();
		(canvas().element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => cue()).toBe('Village here');
		await userEvent.keyboard('{Enter}');
		await expect.element(field('Name this village')).toHaveFocus();
		// The field stands beside the mark it names, not over it.
		const at = editor.screenOf(waiting(editor)?.stand ?? INLAND);
		const host = canvas().element().getBoundingClientRect();
		const box = field('Name this village').element().getBoundingClientRect();
		expect(box.left - host.left).toBeGreaterThan(at.x);
		expect(Math.abs((box.top + box.bottom) / 2 - host.top - at.y)).toBeLessThanOrEqual(1);
		await userEvent.keyboard('Holt{Enter}');
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Holt']);
		await expect.element(canvas()).toHaveFocus();
		// Its name stands as a tag beside its mark.
		await expect.element(tag('Holt')).toBeInTheDocument();
		const mark = editor.screenOf(editor.points[0] ?? INLAND);
		const label = tag('Holt').element().getBoundingClientRect();
		expect(label.left - host.left).toBeGreaterThan(mark.x);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('says what a click would put, puts it on a click, and selects a mark clicked on', async () => {
		const editor = await shown();
		const middle = editor.screenOf(INLAND);
		pointer('pointermove', middle);
		await expect.poll(() => cue()).toBe('Village here');
		pointer('pointerdown', middle);
		pointer('pointerup', middle);
		await expect.element(field('Name this village')).toHaveFocus();
		await userEvent.keyboard('Holt{Enter}');
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Holt']);
		await derived(editor);
		editor.select(undefined);
		// Over the mark the pointer says its name; a click there selects it and puts nothing.
		pointer('pointermove', { x: middle.x + 1, y: middle.y });
		pointer('pointermove', middle);
		await expect.poll(() => cue()).toBe('Holt, village');
		pointer('pointerdown', middle);
		pointer('pointerup', middle);
		await expect.poll(() => editor.selectedId).toBe(editor.entities[0]?.id);
		expect(editor.naming).toBeUndefined();
		expect(editor.points).toHaveLength(1);
	});

	describe('their names', () => {
		const layer = () => document.querySelector<HTMLElement>('[data-slot="name-tags"]');
		const own = (name: string) => (tag(name).element() as HTMLElement).style.transform;
		/** Where a tag stands: its left edge and the height of its middle, from the canvas's corner. */
		const tagAt = (name: string): Point => {
			const host = canvas().element().getBoundingClientRect();
			const box = tag(name).element().getBoundingClientRect();
			return { x: box.left - host.left, y: (box.top + box.bottom) / 2 - host.top };
		};
		/** Where the tag of a mark belongs: beside the mark, clear of it. */
		const besideMark = (editor: Editor, id: string): Point => {
			const entity = editor.entity(id);
			if (!entity) throw new Error(`Nothing is named by ${id}`);
			const mark = editor.screenOf(editor.standing(entity));
			const clear = (editor.tagOffsetM(entity) ?? 0) * editor.pixelsPerMeter + POINT_TAG_GAP_PX;
			return { x: mark.x + clear, y: mark.y };
		};
		const off = (a: Point, b: Point) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

		/** A village and a capital, both in view. */
		async function two(): Promise<{ editor: Editor; holt: string; seat: string }> {
			const editor = await shown();
			const holt = await put(editor, INLAND, 'Holt');
			editor.chooseToolOption(SETTLEMENT, 3);
			const seat = await put(editor, ELSEWHERE, 'Seat');
			await expect.element(tag('Holt')).toBeInTheDocument();
			await expect.element(tag('Seat')).toBeInTheDocument();
			return { editor, holt, seat };
		}

		it('go with the map by one move of them all: a pan lays none of them out again', async () => {
			const { editor } = await two();
			const NUDGE = { x: 7, y: -5 };
			const before = {
				layer: layer()?.style.transform,
				own: [own('Holt'), own('Seat')],
				at: [tagAt('Holt'), tagAt('Seat')],
			};
			editor.view = panBy(editor.view, NUDGE.x, NUDGE.y, editor.bounds, editor.viewport);
			await expect.poll(() => layer()?.style.transform).not.toBe(before.layer);
			expect([own('Holt'), own('Seat')]).toEqual(before.own);
			for (const [k, name] of ['Holt', 'Seat'].entries()) {
				const was = before.at[k] ?? { x: 0, y: 0 };
				expect(off(tagAt(name), { x: was.x + NUDGE.x, y: was.y + NUDGE.y })).toBeLessThanOrEqual(
					TAG_WITHIN_PX,
				);
			}
		});

		it('stand beside their marks wherever the map is taken, far or near', async () => {
			const { editor, holt, seat } = await two();
			const checked = async () => {
				for (const [name, id] of [
					['Holt', holt],
					['Seat', seat],
				] as const) {
					await expect
						.poll(() => off(tagAt(name), besideMark(editor, id)))
						.toBeLessThanOrEqual(TAG_WITHIN_PX);
				}
			};
			await checked();
			// Far enough that the tags are laid out afresh, then nearer, then back again.
			const MOVES: readonly (Point | number)[] = [
				{ x: 150, y: 100 },
				{ x: 3, y: 2 },
				1.5,
				{ x: -170, y: -120 },
				1 / 3,
				{ x: 40, y: -30 },
			];
			for (const move of MOVES) {
				if (typeof move === 'number') editor.zoomBy(move);
				else editor.view = panBy(editor.view, move.x, move.y, editor.bounds, editor.viewport);
				await checked();
			}
		});

		it('are shown for the largest marks first, where more marks stand in view than names can be read', async () => {
			const editor = await shown({ x: 0, y: 0 });
			// A grid of villages, wide enough that from near only some of it is in view.
			const SPACING_M = 100_000;
			const COLUMNS = 12;
			const CAPITALS = ['Seat', 'Throne'];
			const villages = MOST_MARK_TAGS + 10;
			const at = (k: number) => ({
				x: ((k % COLUMNS) - COLUMNS / 2) * SPACING_M,
				y: (Math.floor(k / COLUMNS) - COLUMNS / 2) * SPACING_M,
			});
			const village = (k: number) => `e_village_${String(k).padStart(3, '0')}`;
			for (let k = 0; k < villages; k++) {
				placePoint(editor.world.session, {
					entityId: village(k),
					featureId: `f_village_${k}`,
					kind: 'settlement',
					classId: 'village',
					name: `Village ${k}`,
					at: at(k),
				});
			}
			// The capitals come last, by where they stand and by their ids.
			for (const [k, name] of CAPITALS.entries()) {
				placePoint(editor.world.session, {
					entityId: `e_zz_capital_${k}`,
					featureId: `f_capital_${k}`,
					kind: 'settlement',
					classId: 'capital',
					name,
					at: at(villages + k),
				});
			}
			await derived(editor);
			const shownTags = () => document.querySelectorAll('[data-name-tag]').length;
			await expect.poll(shownTags).toBe(MOST_MARK_TAGS);
			// The capitals have their names, and as many villages as there is room left for.
			for (const name of CAPITALS) await expect.element(tag(name)).toBeInTheDocument();
			const unnamed = MOST_MARK_TAGS - CAPITALS.length;
			await expect.element(tag(`Village ${unnamed - 1}`)).toBeInTheDocument();
			await expect.element(tag(`Village ${unnamed}`)).not.toBeInTheDocument();
			// One that is selected has its name shown, whatever its size.
			editor.select(village(unnamed));
			await expect.element(tag(`Village ${unnamed}`)).toBeInTheDocument();
			expect(shownTags()).toBe(MOST_MARK_TAGS + 1);
			editor.select(undefined);
			await expect.element(tag(`Village ${unnamed}`)).not.toBeInTheDocument();
			// Seen from near, fewer stand in view, and every one of them has its name.
			const near = editor.pageOf(at(unnamed));
			editor.view = { centerX: near.x, centerY: near.y, magnification: MAX_MAGNIFICATION };
			await expect.element(tag(`Village ${unnamed}`)).toBeInTheDocument();
			expect(shownTags()).toBeLessThan(MOST_MARK_TAGS);
			expect(shownTags()).toBeGreaterThan(1);
		});
	});

	it('says by its cursor what a click would do before the engine has said where it would stand', async () => {
		let answer = () => {};
		const asked = new Promise<void>((resolve) => {
			answer = resolve;
		});
		const editor = await shown(INLAND, {
			...immediateEngine,
			stand: async (id, at, reachM) => {
				await asked;
				return immediateEngine.stand(id, at, reachM);
			},
		});
		const cursor = () => getComputedStyle(canvas().element()).cursor;
		pointer('pointermove', editor.screenOf(INLAND));
		// A click here puts a settlement, though where it would stand is not known yet.
		await expect.poll(cursor).toBe('crosshair');
		expect(editor.pointGhost).toBeUndefined();
		pointer('pointermove', editor.screenOf(BEYOND_THE_WORLD));
		await expect.poll(cursor).toBe('not-allowed');
		answer();
	});

	it('moves a mark dragged with the pointer, and leaves it where it was on Escape', async () => {
		const editor = await shown();
		const holt = await put(editor, INLAND, 'Holt');
		const from = editor.screenOf(INLAND);
		const to = { x: from.x + 120, y: from.y + 40 };
		pointer('pointerdown', from);
		pointer('pointermove', { x: from.x + 30, y: from.y + 10 });
		await expect.poll(() => editor.movingId).toBe(holt);
		pointer('pointermove', to);
		await expect.poll(() => cue()).toBe('Move Holt here');
		pointer('pointerup', to);
		await expect.poll(() => editor.movingId).toBeUndefined();
		await derived(editor);
		const moved = editor.screenOf(editor.points[0] ?? INLAND);
		expect(apart(moved, to)).toBeLessThan(2);
		// A drag given up moves nothing.
		const there = { ...(editor.points[0] ?? INLAND) };
		pointer('pointerdown', moved);
		pointer('pointermove', { x: moved.x - 60, y: moved.y });
		await expect.poll(() => editor.movingId).toBe(holt);
		pointer('pointercancel', { x: moved.x - 60, y: moved.y });
		expect(editor.movingId).toBeUndefined();
		expect(editor.points[0]).toMatchObject({ x: there.x, y: there.y });
	});
});
