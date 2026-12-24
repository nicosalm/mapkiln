import { createSession, paintZone } from '@map/doc';
import { describe, expect, it } from 'vitest';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import { stageById } from './stages';
import { toolById, toolsOf, ZONE_MODES } from './tools';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const FOREST = { layer: 'cover', value: 'forest' } as const;
const AREA = toolById('zone');
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const FOREST_HALF_M = 60_000;
const FIELD_HALF_M = 100_000;
const WEST = { x: -150_000, y: 0 };
const EAST = { x: 200_000, y: 0 };
const SOUTH = { x: 0, y: 250_000 };
const OPEN_SEA = { x: 2_500_000, y: 0 };
/** A name stands within a quarter of a millimeter on paper of the roomiest point: 2.5 km here. */
const STAND_WITHIN_M = 2_500;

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

/** A rainless land with a forest in its west, in the stage where areas are painted, Area tool in hand. */
async function world(): Promise<Editor> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.paint(FOREST, [square(WEST, FOREST_HALF_M)], CORRIDOR_M);
	editor.tool = 'zone';
	await derived(editor);
	return editor;
}

/** A stroke of the Area tool over a square of ground. */
function stroke(editor: Editor, at: Point, half = FIELD_HALF_M): void {
	editor.stroke(AREA, [square(at, half)], CORRIDOR_M);
}

/** Paints an area and names it; gives the id it is named by. */
async function area(editor: Editor, at: Point, name: string, half?: number): Promise<string> {
	editor.select(undefined);
	stroke(editor, at, half);
	editor.commitName(name);
	await derived(editor);
	const id = editor.selectedId;
	if (!id) throw new Error(`No area was named ${name}`);
	return id;
}

function click(editor: Editor, ground: Point): Promise<void> {
	return editor.clickAt(editor.pageOf(ground));
}

const waiting = (editor: Editor) =>
	editor.naming && 'ground' in editor.naming ? editor.naming.ground : undefined;
const modes = (editor: Editor) =>
	editor.toolOptions(AREA).map(({ label, chosen, disabledReason }) => ({
		label,
		chosen,
		usable: disabledReason === undefined,
	}));
const zoneAt = async (editor: Editor, { x, y }: Point) =>
	(
		await immediateEngine.pick(editor.world.summary.id, x, y, {
			reachM: 0,
			stepM: 10_000,
			only: 'zone',
		})
	).map(({ entityId }) => entityId);

describe('the Area tool', () => {
	it('belongs to Places: its key goes there from Terrain, and does nothing where the world is only viewed', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		expect(toolsOf('places').map(({ id }) => id)).toEqual([
			'select',
			'point',
			'route',
			'polity',
			'zone',
			'piece',
			'pan',
			'measure',
		]);
		expect(toolsOf('terrain').map(({ id }) => id)).not.toContain('zone');
		expect(toolsOf('view').map(({ id }) => id)).not.toContain('zone');
		editor.tool = 'zone';
		expect([editor.stage, editor.tool]).toEqual(['places', 'zone']);
		editor.stage = 'view';
		editor.tool = 'zone';
		expect([editor.stage, editor.tool]).toEqual(['view', 'select']);
		expect(stageById('places').hint).toMatch(/area/);
	});

	it('paints no layer: its strokes are an area’s own', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		expect(editor.paintTarget(AREA)).toBeUndefined();
		expect(editor.paintsZones).toBe(false);
		editor.tool = 'zone';
		expect(editor.paintsZones).toBe(true);
	});
});

describe('painting an area', () => {
	it('holds the ground painted until it has a name: nothing is in the world before', async () => {
		const editor = await world();
		const { revision, canUndo } = editor;
		const undoable = editor.world.session.undo.undoStack.length;
		stroke(editor, EAST);
		expect(waiting(editor)?.strokes).toHaveLength(1);
		expect(editor.entities).toEqual([]);
		expect(editor.zones).toEqual([]);
		expect(editor.revision).toBe(revision);
		expect(editor.canUndo).toBe(canUndo);
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable);
		// The name is typed where it will stand: in the middle of the ground.
		expect(Math.abs((editor.namingAt?.x ?? 0) - EAST.x)).toBeLessThanOrEqual(STAND_WITHIN_M);
		expect(Math.abs((editor.namingAt?.y ?? 0) - EAST.y)).toBeLessThanOrEqual(STAND_WITHIN_M);
	});

	it('makes the area with its name as one undo step, selects it, and stands its name where it was typed', async () => {
		const editor = await world();
		const undoable = editor.world.session.undo.undoStack.length;
		stroke(editor, EAST);
		const typedAt = editor.namingAt;
		editor.commitName('  Hyrule Field ');
		expect(editor.naming).toBeUndefined();
		expect(editor.entities).toMatchObject([{ type: 'zone', name: 'Hyrule Field' }]);
		expect(editor.zones).toMatchObject([{ classId: 'area', ops: [{ adds: true }] }]);
		const [field] = editor.entities;
		expect(editor.zones[0]?.id).toBe(field?.id);
		expect(editor.selectedId).toBe(field?.id);
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable + 1);
		// Its name stands where it was typed at once, before the engine has said where.
		expect(editor.standing(field ?? ({} as never))).toMatchObject({ ...typedAt });
		expect(editor.isUnplaced(field ?? ({} as never))).toBe(false);
		await derived(editor);
		const place = editor.places.get(field?.id ?? '');
		expect(place?.thing).toEqual({ type: 'zone', classId: 'area' });
		expect({ x: place?.x, y: place?.y }).toEqual(typedAt);
		expect(editor.nounOfEntity(field ?? ({} as never))).toBe('area');
		editor.undo();
		expect(editor.entities).toEqual([]);
		expect(editor.zones).toEqual([]);
		expect(editor.selectedId).toBeUndefined();
		editor.redo();
		expect(editor.entities).toMatchObject([{ type: 'zone', name: 'Hyrule Field' }]);
		expect(editor.zones).toHaveLength(1);
	});

	it('joins further strokes to ground that waits, and makes one area of them', async () => {
		const editor = await world();
		const undoable = editor.world.session.undo.undoStack.length;
		stroke(editor, EAST, 50_000);
		const first = waiting(editor);
		stroke(editor, { x: EAST.x + 60_000, y: EAST.y }, 50_000);
		expect(waiting(editor)?.strokes).toHaveLength(2);
		expect(waiting(editor)?.strokes[0]).toBe(first?.strokes[0]);
		// The name moves to the middle of the whole.
		expect((editor.namingAt?.x ?? 0) - (first?.at.x ?? 0)).toBeGreaterThan(10_000);
		editor.commitName('The Marches');
		expect(editor.zones).toMatchObject([{ ops: [{ adds: true }, { adds: true }] }]);
		expect(editor.entities).toHaveLength(1);
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable + 1);
	});

	it('keeps the name being typed through a stroke that joins the ground, and gives it once the stroke is done', async () => {
		const editor = await world();
		stroke(editor, EAST, 50_000);
		// The next stroke begins: the field loses the keyboard to it, and gives what was typed.
		editor.beginStroke(AREA);
		editor.commitName('Hyr');
		expect(waiting(editor)?.strokes).toHaveLength(1);
		expect(editor.entities).toEqual([]);
		stroke(editor, { x: EAST.x + 60_000, y: EAST.y }, 50_000);
		expect(waiting(editor)?.strokes).toHaveLength(2);
		editor.commitName('Hyrule Field');
		expect(editor.entities).toMatchObject([{ name: 'Hyrule Field' }]);
		expect(editor.zones[0]?.ops).toHaveLength(2);
	});

	it('gives the name typed when a stroke was begun and abandoned, or belongs to another tool', async () => {
		const editor = await world();
		stroke(editor, EAST, 50_000);
		editor.beginStroke(AREA);
		editor.cancelStroke();
		editor.commitName('Hyrule Field');
		expect(editor.entities).toMatchObject([{ name: 'Hyrule Field' }]);
		editor.select(undefined);
		stroke(editor, SOUTH, 50_000);
		editor.beginStroke(toolById('land'));
		editor.commitName('The Moor');
		expect(editor.entities.map(({ name }) => name).sort()).toEqual(['Hyrule Field', 'The Moor']);
	});

	it('goes on waiting while nothing is typed, and lets the ground go when the name is given up', async () => {
		const editor = await world();
		stroke(editor, EAST);
		const ground = waiting(editor);
		editor.commitName('   ');
		expect(waiting(editor)).toBe(ground);
		editor.cancelNaming();
		expect(editor.naming).toBeUndefined();
		editor.commitName('Too late');
		expect(editor.entities).toEqual([]);
		expect(editor.zones).toEqual([]);
	});

	it('lets waiting ground go when something else is selected, Escape is pressed or the stage is left', async () => {
		const editor = await world();
		const forest = await (async () => {
			editor.tool = 'select';
			await click(editor, WEST);
			editor.commitName('Greywood');
			await derived(editor);
			editor.tool = 'zone';
			return editor.selectedId;
		})();
		const leave: ((editor: Editor) => void)[] = [
			(painting) => painting.select(forest),
			(painting) => painting.escape(),
			(painting) => {
				painting.stage = 'terrain';
			},
		];
		for (const left of leave) {
			editor.tool = 'zone';
			editor.select(undefined);
			stroke(editor, EAST);
			expect(waiting(editor)).toBeDefined();
			left(editor);
			expect(editor.naming).toBeUndefined();
			expect(editor.trailRings).toBeUndefined();
		}
		expect(editor.zones).toEqual([]);
	});

	it('takes a stroke that covers no ground of the world as nothing to name', async () => {
		const editor = await world();
		const beyond = { x: editor.bounds.maxX + 500_000, y: 0 };
		editor.trail.draw([square(beyond, FIELD_HALF_M)]);
		stroke(editor, beyond);
		expect(editor.naming).toBeUndefined();
		expect(editor.trailRings).toBeUndefined();
	});

	it('changes nothing in the terrain: every tile is the object it was', async () => {
		const editor = await world();
		const before = editor.scene;
		await area(editor, EAST, 'Hyrule Field');
		expect(editor.scene?.items).toHaveLength(before?.items.length ?? -1);
		expect(editor.scene?.items.every((item, index) => item === before?.items[index])).toBe(true);
		expect(editor.strokeCount).toBe(2);
	});

	it('lies over land, forest and sea alike, and over other areas', async () => {
		const editor = await world();
		const wide = await area(editor, { x: 0, y: 0 }, 'The Realm', LAND_HALF_M * 2);
		const glade = await area(editor, WEST, 'The Glade', FOREST_HALF_M / 2);
		expect(editor.unplaced).toEqual([]);
		// Where both lie, the smaller is the more particular thing to mean.
		expect(await zoneAt(editor, WEST)).toEqual([glade, wide]);
		expect(await zoneAt(editor, { x: LAND_HALF_M * 1.5, y: 0 })).toEqual([wide]);
		expect(await zoneAt(editor, OPEN_SEA)).toEqual([]);
	});

	it('keeps a stroke’s trail in view until the map shows the area', async () => {
		const editor = await world();
		const drawn = [square(EAST, FIELD_HALF_M)];
		editor.trail.draw(drawn);
		expect(editor.trailRings).toEqual(drawn);
		stroke(editor, EAST);
		// Let go, the stroke is the waiting ground's: it stays while the name is typed.
		expect(editor.trail.rings).toBeUndefined();
		expect(editor.trailRings).toEqual(drawn);
		editor.commitName('Hyrule Field');
		expect(editor.trailRings).toEqual(drawn);
		await derived(editor);
		expect(editor.trailRings).toBeUndefined();
	});

	it('reads an area another hand painted, and never takes it back by its own undo', async () => {
		const editor = await world();
		const undoable = editor.world.session.undo.undoStack.length;
		paintZone(createSession(editor.world.doc, 'someone else'), {
			entityId: 'e_theirs',
			featureId: 'f_theirs',
			classId: 'area',
			name: 'Elsewhere',
			strokes: [{ id: 'zop_theirs', shape: [square(SOUTH, 50_000)] }],
			now: 0,
		});
		expect(editor.entities.map(({ name }) => name)).toEqual(['Elsewhere']);
		await derived(editor);
		expect(editor.places.get('e_theirs')?.thing).toEqual({ type: 'zone', classId: 'area' });
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable);
	});
});

describe('what a stroke of the Area tool does', () => {
	it('offers New, Add and Clear, the last two only with an area selected', async () => {
		const editor = await world();
		expect(modes(editor)).toEqual([
			{ label: 'New', chosen: true, usable: true },
			{ label: 'Extend', chosen: false, usable: false },
			{ label: 'Erase', chosen: false, usable: false },
		]);
		expect(editor.toolOptions(AREA)[1]?.disabledReason).toMatch(/Select an area/);
		// A choice that cannot be made is not made.
		editor.chooseToolOption(AREA, 1);
		expect(editor.zoneMode).toBe('new');
		await area(editor, EAST, 'Hyrule Field');
		expect(modes(editor).map(({ usable }) => usable)).toEqual([true, true, true]);
		expect(editor.zoneMode).toBe('new');
		editor.chooseToolOption(AREA, 1);
		expect(editor.zoneMode).toBe('add');
		editor.chooseToolOption(AREA, 2);
		expect(modes(editor).map(({ chosen }) => chosen)).toEqual([false, false, true]);
		editor.chooseToolOption(AREA, ZONE_MODES.length + 3);
		expect(editor.zoneMode).toBe('clear');
	});

	it('starts afresh at New when another area is selected, or none', async () => {
		const editor = await world();
		const field = await area(editor, EAST, 'Hyrule Field');
		const moor = await area(editor, SOUTH, 'The Moor', 50_000);
		editor.zoneMode = 'add';
		editor.select(field);
		expect(editor.zoneMode).toBe('new');
		editor.zoneMode = 'clear';
		editor.select(field);
		expect(editor.zoneMode).toBe('clear');
		editor.select(undefined);
		expect(editor.zoneMode).toBe('new');
		editor.select(moor);
		expect(editor.zoneMode).toBe('new');
	});

	it('works on an area alone: with a forest’s name selected, a stroke makes a new area', async () => {
		const editor = await world();
		editor.tool = 'select';
		await click(editor, WEST);
		editor.commitName('Greywood');
		await derived(editor);
		editor.tool = 'zone';
		expect(editor.selectedZone).toBeUndefined();
		expect(modes(editor).map(({ usable }) => usable)).toEqual([true, false, false]);
		stroke(editor, EAST);
		expect(waiting(editor)).toBeDefined();
	});

	it('adds ground to the selected area and takes ground away, a stroke and an undo step at a time', async () => {
		const editor = await world();
		const field = await area(editor, EAST, 'Hyrule Field');
		const beside = { x: EAST.x + FIELD_HALF_M * 1.5, y: EAST.y };
		expect(await zoneAt(editor, beside)).toEqual([]);
		editor.zoneMode = 'add';
		stroke(editor, beside);
		expect(editor.naming).toBeUndefined();
		expect(editor.selectedId).toBe(field);
		await derived(editor);
		expect(await zoneAt(editor, beside)).toEqual([field]);
		editor.zoneMode = 'clear';
		stroke(editor, EAST, FIELD_HALF_M / 2);
		await derived(editor);
		expect(await zoneAt(editor, EAST)).toEqual([]);
		expect(await zoneAt(editor, beside)).toEqual([field]);
		expect(editor.zones[0]?.ops.map(({ adds }) => adds)).toEqual([true, true, false]);
		// The name moved to where the area is roomiest now.
		expect(editor.places.get(field)?.x).toBeGreaterThan(EAST.x + FIELD_HALF_M / 2);
		editor.undo();
		await derived(editor);
		expect(await zoneAt(editor, EAST)).toEqual([field]);
		editor.undo();
		await derived(editor);
		expect(await zoneAt(editor, beside)).toEqual([]);
		expect(editor.entities).toHaveLength(1);
	});

	it('lists an area with no ground left as unplaced, and paints its ground back', async () => {
		const editor = await world();
		const field = await area(editor, EAST, 'Hyrule Field');
		editor.zoneMode = 'clear';
		stroke(editor, EAST, FIELD_HALF_M * 2);
		await derived(editor);
		expect(editor.unplaced.map(({ name }) => name)).toEqual(['Hyrule Field']);
		expect(editor.nounOfEntity(editor.unplaced[0] ?? ({} as never))).toBe('area');
		expect(stageById('places').waiting?.count(editor)).toBe(1);
		// From another stage and tool, painting into it brings the tool and the area to hand.
		editor.select(undefined);
		editor.tool = 'land';
		editor.paintInto(field);
		expect([editor.stage, editor.tool, editor.selectedId, editor.zoneMode]).toEqual([
			'places',
			'zone',
			field,
			'add',
		]);
		stroke(editor, SOUTH, 50_000);
		await derived(editor);
		expect(editor.unplaced).toEqual([]);
		expect(await zoneAt(editor, SOUTH)).toEqual([field]);
	});

	it('paints into nothing that is no area', async () => {
		const editor = await world();
		editor.tool = 'select';
		await click(editor, WEST);
		editor.commitName('Greywood');
		const forest = editor.selectedId ?? '';
		editor.paintInto(forest);
		expect(editor.tool).toBe('select');
		editor.paintInto('e_none');
		expect(editor.tool).toBe('select');
	});
});

describe('an area among what is named', () => {
	it('is found under a forest and over the land, and selected on a click', async () => {
		const editor = await world();
		const realm = await area(editor, { x: 0, y: 0 }, 'The Realm', LAND_HALF_M / 2 + 50_000);
		editor.tool = 'select';
		editor.select(undefined);
		// On bare land the area is what is meant first; the land under it on the next click.
		await click(editor, EAST);
		expect(editor.selectedId).toBe(realm);
		await click(editor, EAST);
		expect(editor.naming).toMatchObject({ candidates: [{ thing: { type: 'landmass' } }] });
		// In the forest, the forest comes first: it and the land have no names yet.
		editor.select(undefined);
		await click(editor, WEST);
		const candidates =
			editor.naming && 'candidates' in editor.naming ? editor.naming.candidates : [];
		expect(candidates.map(({ thing }) => thing.type)).toEqual(['cover-area', 'landmass']);
	});

	it('says what the pointer is over: the area by its name', async () => {
		const editor = await world();
		const field = await area(editor, EAST, 'Hyrule Field');
		editor.tool = 'select';
		editor.pointAt(editor.pageOf(EAST));
		await expect.poll(() => editor.pointed?.found[0]?.entityId).toBe(field);
		expect(editor.pointed?.found.map(({ thing }) => thing.type)).toEqual(['zone', 'landmass']);
	});

	it('is renamed and removed as any name, its ground going with its name, each one undo step', async () => {
		const editor = await world();
		const field = await area(editor, EAST, 'Hyrule Field');
		editor.rename();
		expect(editor.naming).toEqual({ entityId: field });
		editor.commitName('Gerudo Desert');
		expect(editor.entity(field)?.name).toBe('Gerudo Desert');
		editor.removeName();
		expect(editor.entities).toEqual([]);
		expect(editor.zones).toEqual([]);
		editor.undo();
		expect(editor.entity(field)?.name).toBe('Gerudo Desert');
		expect(editor.zones).toHaveLength(1);
		editor.undo();
		expect(editor.entity(field)?.name).toBe('Hyrule Field');
	});

	it('puts its name where it is pointed, on its own ground and no other, as one undo step', async () => {
		const editor = await world();
		const field = await area(editor, EAST, 'Hyrule Field');
		await area(editor, SOUTH, 'The Moor', 50_000);
		const left = editor.places.get(field);
		const put = { x: EAST.x + 60_000, y: EAST.y - 40_000 };
		const pointedAt = async (ground: Point) => {
			editor.pointAt(undefined);
			editor.pointAt(editor.pageOf(ground));
			await expect.poll(() => editor.pointed).toBeDefined();
			return editor.pointed?.found.map(({ entityId }) => entityId);
		};
		// Its tag taken along: only its own ground is somewhere to put it down.
		editor.startPlacing(field);
		expect([editor.tool, editor.selectedId, editor.placingId]).toEqual(['select', field, field]);
		expect(await pointedAt(put)).toEqual([field]);
		expect(await pointedAt(SOUTH)).toEqual([]);
		expect(await pointedAt(WEST)).toEqual([]);
		const { revision } = editor;
		await editor.placeAt(field, editor.pageOf(SOUTH));
		expect(editor.revision).toBe(revision);
		expect(editor.placingId).toBeUndefined();
		await editor.placeAt(field, editor.pageOf(put));
		expect(editor.revision).toBe(revision + 1);
		await derived(editor);
		const placed = editor.places.get(field);
		expect(placed?.x).toBeCloseTo(put.x, -2);
		expect(placed?.y).toBeCloseTo(put.y, -2);
		expect(editor.standing(editor.entity(field) ?? ({} as never))).toEqual({
			...placed,
		});
		// Its ground is what it was: only where the name stands has changed.
		expect(editor.zones[0]?.ops).toHaveLength(1);
		editor.undo();
		await derived(editor);
		expect(editor.places.get(field)).toEqual(left);
	});

	it('puts its name by a click too, once it is being placed', async () => {
		const editor = await world();
		const field = await area(editor, EAST, 'Hyrule Field');
		const put = { x: EAST.x - 50_000, y: EAST.y + 50_000 };
		editor.startPlacing(field);
		// A click off its ground does nothing: the name is still to be placed.
		await click(editor, SOUTH);
		expect(editor.placingId).toBe(field);
		await click(editor, put);
		expect(editor.placingId).toBeUndefined();
		await derived(editor);
		expect(editor.places.get(field)?.x).toBeCloseTo(put.x, -2);
		editor.startPlacing(field);
		editor.escape();
		expect(editor.placingId).toBeUndefined();
		expect(editor.selectedId).toBe(field);
	});

	it('stands where its ground is roomiest once the ground under its name is erased, and where it was put when that is back', async () => {
		const editor = await world();
		const field = await area(editor, EAST, 'Hyrule Field');
		const put = { x: EAST.x + 60_000, y: EAST.y };
		await editor.placeAt(field, editor.pageOf(put));
		await derived(editor);
		const placed = editor.places.get(field);
		editor.tool = 'zone';
		editor.select(field);
		editor.zoneMode = 'clear';
		stroke(editor, put, 30_000);
		await derived(editor);
		const moved = editor.places.get(field);
		expect(moved?.thing).toEqual({ type: 'zone', classId: 'area' });
		expect(Math.abs((moved?.x ?? 0) - put.x)).toBeGreaterThan(30_000);
		expect(await zoneAt(editor, { x: moved?.x ?? 0, y: moved?.y ?? 0 })).toEqual([field]);
		editor.undo();
		await derived(editor);
		expect(editor.places.get(field)).toEqual(placed);
	});

	it('points a name a seed holds at another thing of its kind, as it always did', async () => {
		const editor = await world();
		editor.tool = 'select';
		await click(editor, WEST);
		editor.commitName('Greywood');
		await derived(editor);
		const forest = editor.selectedId ?? '';
		const within = { x: WEST.x + 30_000, y: WEST.y - 20_000 };
		await editor.placeAt(forest, editor.pageOf(within));
		expect(editor.entity(forest)?.x).toBeCloseTo(within.x, -2);
		expect(editor.entity(forest)?.y).toBeCloseTo(within.y, -2);
	});

	it('outlines the selected area, and no other area in its place while the map catches up', async () => {
		const editor = await world();
		const realm = await area(editor, { x: 0, y: 0 }, 'The Realm', LAND_HALF_M / 2);
		await editor.outlineSelected();
		expect(editor.selectedFound?.entityId).toBe(realm);
		// An area just named inside it: until the engine knows it, nothing is outlined for it.
		editor.select(undefined);
		stroke(editor, EAST, 50_000);
		editor.commitName('The Glade');
		await editor.outlineSelected();
		expect(editor.selectedFound?.entityId).not.toBe(realm);
		await derived(editor);
		await editor.outlineSelected();
		expect(editor.selectedFound?.entityId).toBe(editor.selectedId);
	});

	it('outlines every area while the Area tool is in hand, and none of them otherwise', async () => {
		const editor = await world();
		const field = await area(editor, EAST, 'Hyrule Field');
		const moor = await area(editor, SOUTH, 'The Moor', 50_000);
		await editor.outlineZones();
		expect(editor.zoneOutlines.map(({ entityId }) => entityId).sort()).toEqual(
			[field, moor].sort(),
		);
		expect(editor.zoneOutlines.every(({ chosen, rings }) => !chosen && rings.length === 1)).toBe(
			true,
		);
		// The selected one is drawn as what is chosen, once, and the rest as they lie.
		await editor.outlineSelected();
		expect(editor.outlines.map(({ chosen }) => chosen)).toEqual([false, true]);
		// Where it is drawn on the page: lifted with the ground it lies on.
		const [ring] = editor.zoneOutlines.find(({ entityId }) => entityId === field)?.rings ?? [];
		const xs = Array.from(ring ?? []).filter((_, k) => k % 2 === 0);
		expect(Math.min(...xs)).toBeCloseTo(EAST.x - FIELD_HALF_M, -4);
		editor.tool = 'select';
		await editor.outlineZones();
		expect(editor.zoneOutlines).toEqual([]);
		expect(editor.outlines.map(({ chosen }) => chosen)).toEqual([true]);
	});
});
