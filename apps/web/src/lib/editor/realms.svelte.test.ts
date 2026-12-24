import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { heldEngine, immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import { groupLabel } from './names';
import OutlinePanel from './outline-panel.svelte';
import { stageById } from './stages';
import ToolOptions from './tool-options.svelte';
import { POLITY_MODES, toolById, toolHint, toolLabel, toolsOf } from './tools';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const REALM = toolById('polity');
const AREA = toolById('zone');
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const REALM_HALF_M = 120_000;
const WEST = { x: -200_000, y: 0 };
const EAST = { x: 200_000, y: 0 };
const SOUTH = { x: 0, y: 250_000 };
const OPEN_SEA = { x: 2_500_000, y: 0 };
/** A name stands within a quarter of a millimeter on paper of the roomiest point: 2.5 km here. */
const STAND_WITHIN_M = 2_500;
/** The land's edge is roughened: a point this far inside what was painted is on land. */
const WELL_ASHORE_M = 60_000;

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

/** A rainless square of land, in the stage where realms are painted, the Realm tool in hand. */
async function world(engine = immediateEngine): Promise<Editor> {
	const editor = new Editor(testWorld(), engine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.tool = 'polity';
	await derived(editor);
	return editor;
}

const waiting = (editor: Editor) =>
	editor.naming && 'ground' in editor.naming ? editor.naming.ground : undefined;

/** A stroke of the Realm tool over a square of ground: waited for until the engine has said what it comes to. */
async function stroke(editor: Editor, at: Point, half = REALM_HALF_M): Promise<void> {
	const before = waiting(editor)?.strokes.length ?? 0;
	const { revision } = editor;
	// The canvas shows what the brush paints while it is drawn, and lets the stroke go.
	editor.trail.draw([square(at, half)]);
	editor.stroke(REALM, [square(at, half)], CORRIDOR_M);
	if (editor.polityMode === 'new') {
		await expect.poll(() => waiting(editor)?.strokes.length).toBe(before + 1);
	} else {
		expect(editor.revision).toBe(revision + 1);
	}
}

/** Paints a realm and names it; gives the id it is named by. */
async function realm(editor: Editor, at: Point, name: string, half?: number): Promise<string> {
	editor.select(undefined);
	await stroke(editor, at, half);
	editor.commitName(name);
	await derived(editor);
	const id = editor.selectedId;
	if (!id) throw new Error(`No realm was named ${name}`);
	return id;
}

function click(editor: Editor, ground: Point): Promise<void> {
	return editor.clickAt(editor.pageOf(ground));
}

const modes = (editor: Editor) =>
	editor.toolOptions(REALM).map(({ label, chosen, disabledReason }) => ({
		label,
		chosen,
		usable: disabledReason === undefined,
	}));
const holderAt = async (editor: Editor, { x, y }: Point) =>
	(
		await immediateEngine.pick(editor.world.summary.id, x, y, {
			reachM: 0,
			stepM: 10_000,
			only: 'polity',
		})
	).map(({ entityId }) => entityId);
const colorOf = (editor: Editor, id: string) =>
	editor.polities.find((polity) => polity.id === id)?.color;

describe('the Realm tool', () => {
	it('belongs to Places and is called what the world’s content pack calls a polity', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		const { content } = editor;
		expect(toolLabel(REALM, content)).toBe('Realm');
		expect(toolHint(REALM, 'places', content)).toMatch(/Paint a realm/);
		expect(toolsOf('places', content).map(({ id }) => id)).toContain('polity');
		expect(toolsOf('terrain', content).map(({ id }) => id)).not.toContain('polity');
		expect(toolsOf('view', content).map(({ id }) => id)).not.toContain('polity');
		// A pack that names no polity has no such tool: nothing is offered that cannot be done.
		const without = { ...content, polities: [] };
		expect(toolsOf('places', without).map(({ id }) => id)).not.toContain('polity');
		expect(groupLabel('polity', content)).toBe('Realms');
		expect(stageById('places').hint).toMatch(/realms/);
	});

	it('goes to Places from Terrain by its key, and does nothing where the world is only viewed', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.tool = 'polity';
		expect([editor.stage, editor.tool]).toEqual(['places', 'polity']);
		editor.stage = 'view';
		editor.tool = 'polity';
		expect([editor.stage, editor.tool]).toEqual(['view', 'select']);
	});

	it('paints no class on a layer: what it paints is held under a name', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		expect(editor.paintTarget(REALM)).toBeUndefined();
		// Realms show on the map: no outline of them is called for while their tool is in hand.
		editor.tool = 'polity';
		expect(editor.paintsZones).toBe(false);
	});
});

describe('founding a realm', () => {
	it('holds the land painted until it has a name: nothing is in the world before', async () => {
		const editor = await world();
		const { revision, canUndo } = editor;
		const undoable = editor.world.session.undo.undoStack.length;
		await stroke(editor, EAST);
		expect(waiting(editor)).toMatchObject({ kind: 'polity' });
		expect(editor.entities).toEqual([]);
		expect(editor.polities).toEqual([]);
		expect(editor.layers.political).toEqual([]);
		expect(editor.revision).toBe(revision);
		expect(editor.canUndo).toBe(canUndo);
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable);
		// What was painted stays in view where the brush went.
		expect(editor.trailRings?.length).toBeGreaterThan(0);
	});

	it('types the name where it will stand: on the land the strokes take in, not on the water', async () => {
		const editor = await world();
		// Half of this stroke lies out at sea: the realm is the half on land.
		const coast = { x: LAND_HALF_M, y: 0 };
		await stroke(editor, coast);
		const at = editor.namingAt;
		expect(at?.x).toBeLessThan(LAND_HALF_M);
		expect(at?.x).toBeGreaterThan(LAND_HALF_M - REALM_HALF_M);
		editor.commitName('Arendor');
		await derived(editor);
		const [arendor] = editor.entities;
		// The engine puts the name where it was typed: it worked the point out the same way.
		const place = editor.places.get(arendor?.id ?? '');
		expect({ x: place?.x, y: place?.y }).toEqual(at);
	});

	it('keeps the name where it was typed while a map of the world before it lands', async () => {
		const held = heldEngine();
		const editor = await world(held.engine);
		// Half of this stroke lies out at sea: the name stands on the half on land.
		await stroke(editor, { x: LAND_HALF_M, y: 0 });
		const at = { ...(editor.namingAt ?? OPEN_SEA) };
		// A change far off is still on its way to the map when the realm is named.
		held.hold();
		editor.paint(LAND, [square(OPEN_SEA, CORRIDOR_M)], CORRIDOR_M);
		const before = editor.revision;
		editor.commitName('Arendor');
		const [arendor] = editor.entities;
		if (!arendor) throw new Error('nothing was named Arendor');
		expect(editor.standing(arendor)).toMatchObject(at);
		held.next();
		await expect.poll(() => editor.sceneRevision).toBe(before);
		expect(editor.standing(arendor)).toMatchObject(at);
		held.free();
		await derived(editor);
		expect(editor.standing(arendor)).toMatchObject(at);
	});

	it('founds the realm with its name as one undo step, selects it, and stands its name where it was typed', async () => {
		const editor = await world();
		const undoable = editor.world.session.undo.undoStack.length;
		await stroke(editor, EAST);
		const typedAt = editor.namingAt;
		expect(Math.abs((typedAt?.x ?? 0) - EAST.x)).toBeLessThanOrEqual(STAND_WITHIN_M);
		editor.commitName('  Arendor ');
		expect(editor.naming).toBeUndefined();
		expect(editor.entities).toMatchObject([{ type: 'polity', name: 'Arendor' }]);
		const [arendor] = editor.entities;
		expect(editor.polities).toEqual([{ id: arendor?.id, classId: 'realm', color: 1 }]);
		expect(editor.layers.political).toMatchObject([{ value: arendor?.id }]);
		expect(editor.selectedId).toBe(arendor?.id);
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable + 1);
		// Its name stands where it was typed at once, before the engine has said where.
		expect(editor.standing(arendor ?? ({} as never))).toMatchObject({ ...typedAt });
		expect(editor.isUnplaced(arendor ?? ({} as never))).toBe(false);
		await derived(editor);
		expect(editor.places.get(arendor?.id ?? '')?.thing).toEqual({
			type: 'polity',
			classId: 'realm',
		});
		expect(editor.nounOfEntity(arendor ?? ({} as never))).toBe('realm');
		expect(await holderAt(editor, EAST)).toEqual([arendor?.id]);
		// The map shows whose land it is: tiles near its edge carry its realm.
		expect(editor.scene?.items.some((item) => item.realms)).toBe(true);
		editor.undo();
		expect(editor.entities).toEqual([]);
		expect(editor.layers.political).toEqual([]);
		expect(editor.selectedId).toBeUndefined();
		editor.redo();
		expect(editor.entities).toMatchObject([{ type: 'polity', name: 'Arendor' }]);
	});

	it('gives each new realm a color of its own, the first the fewest realms have', async () => {
		const editor = await world();
		const arendor = await realm(editor, WEST, 'Arendor', 60_000);
		const belmark = await realm(editor, EAST, 'Belmark', 60_000);
		const corwen = await realm(editor, SOUTH, 'Corwen', 60_000);
		expect([arendor, belmark, corwen].map((id) => colorOf(editor, id))).toEqual([1, 2, 3]);
		// With Belmark gone its color is free again: the next realm takes it.
		editor.removeName(belmark);
		const dunmore = await realm(editor, EAST, 'Dunmore', 60_000);
		expect(colorOf(editor, dunmore)).toBe(2);
	});

	it('founds a realm where the style has no realm colors: it takes the first, for a style that has', async () => {
		const editor = await world();
		const { terrain } = editor.style;
		editor.style = {
			...editor.style,
			terrain: { ...terrain, realm: { ...terrain.realm, colors: [] } },
		};
		await stroke(editor, EAST);
		editor.commitName('Arendor');
		expect(editor.entities.map(({ name }) => name)).toEqual(['Arendor']);
		expect(editor.polities.map(({ color }) => color)).toEqual([1]);
	});

	it('joins further strokes to land that waits, and founds one realm of them', async () => {
		const editor = await world();
		const undoable = editor.world.session.undo.undoStack.length;
		await stroke(editor, EAST, 50_000);
		const first = waiting(editor);
		await stroke(editor, { x: EAST.x + 60_000, y: EAST.y }, 50_000);
		expect(waiting(editor)?.strokes[0]).toBe(first?.strokes[0]);
		expect(waiting(editor)?.entityId).toBe(first?.entityId);
		// The name moves to the middle of the whole.
		await expect.poll(() => (editor.namingAt?.x ?? 0) - (first?.at.x ?? 0)).toBeGreaterThan(10_000);
		editor.commitName('The Marches');
		expect(editor.layers.political).toHaveLength(2);
		expect(editor.entities).toHaveLength(1);
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable + 1);
	});

	it('founds nothing of strokes that take in no land', async () => {
		const editor = await world();
		editor.trail.draw([square(OPEN_SEA, REALM_HALF_M)]);
		editor.stroke(REALM, [square(OPEN_SEA, REALM_HALF_M)], CORRIDOR_M);
		// What was painted is shown while the engine works out what it comes to, and then let go.
		expect(editor.trailRings).toHaveLength(1);
		await expect.poll(() => editor.trailRings).toBeUndefined();
		expect(editor.naming).toBeUndefined();
		editor.commitName('Atlantis');
		expect(editor.entities).toEqual([]);
		expect(editor.layers.political).toEqual([]);
	});

	it('goes on waiting while nothing is typed, and lets the land go when the name is given up', async () => {
		const editor = await world();
		await stroke(editor, EAST);
		const ground = waiting(editor);
		editor.commitName('   ');
		expect(waiting(editor)).toBe(ground);
		editor.cancelNaming();
		expect(editor.naming).toBeUndefined();
		expect(editor.trailRings).toBeUndefined();
		editor.commitName('Too late');
		expect(editor.entities).toEqual([]);
	});

	it('lets waiting land go when Escape is pressed or the stage is left', async () => {
		const editor = await world();
		await stroke(editor, EAST);
		editor.escape();
		expect(editor.naming).toBeUndefined();
		await stroke(editor, EAST);
		editor.stage = 'terrain';
		expect(editor.naming).toBeUndefined();
		expect(editor.entities).toEqual([]);
	});
});

describe('painting land for a realm', () => {
	it('offers what a stroke does: New, Add for the realm selected, and Clear for no one', async () => {
		const editor = await world();
		expect(modes(editor)).toEqual([
			{ label: 'New', chosen: true, usable: true },
			{ label: 'Extend', chosen: false, usable: false },
			{ label: 'Erase', chosen: false, usable: true },
		]);
		const [, add] = editor.toolOptions(REALM);
		expect(add?.disabledReason).toMatch(/Select a realm first/);
		// With none selected Add cannot be chosen, by the bar or by its key; Clear can.
		editor.chooseToolOption(REALM, 1);
		expect(editor.polityMode).toBe('new');
		editor.chooseToolOption(REALM, 2);
		expect(editor.polityMode).toBe('clear');
		editor.chooseToolOption(REALM, 0);
		await realm(editor, WEST, 'Arendor');
		expect(modes(editor).map(({ usable }) => usable)).toEqual([true, true, true]);
		editor.chooseToolOption(REALM, 1);
		expect(editor.polityMode).toBe('add');
		expect(POLITY_MODES.map(({ label }) => label)).toEqual(['New', 'Extend', 'Erase']);
	});

	it('gives land to the selected realm, taken from whoever held it: a stroke, one undo step', async () => {
		const editor = await world();
		const arendor = await realm(editor, WEST, 'Arendor');
		const belmark = await realm(editor, EAST, 'Belmark');
		expect(await holderAt(editor, EAST)).toEqual([belmark]);
		editor.select(arendor);
		editor.polityMode = 'add';
		const undoable = editor.world.session.undo.undoStack.length;
		await stroke(editor, EAST, 50_000);
		await derived(editor);
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable + 1);
		expect(await holderAt(editor, EAST)).toEqual([arendor]);
		// What lies beyond the stroke is Belmark's still.
		expect(await holderAt(editor, { x: EAST.x + 90_000, y: EAST.y })).toEqual([belmark]);
		editor.undo();
		await derived(editor);
		expect(await holderAt(editor, EAST)).toEqual([belmark]);
	});

	it('gives land to no one, with a realm selected or with none', async () => {
		const editor = await world();
		const arendor = await realm(editor, WEST, 'Arendor');
		editor.polityMode = 'clear';
		await stroke(editor, WEST, 50_000);
		await derived(editor);
		expect(await holderAt(editor, WEST)).toEqual([]);
		expect(await holderAt(editor, { x: WEST.x + 90_000, y: WEST.y })).toEqual([arendor]);
		editor.select(undefined);
		expect(editor.polityMode).toBe('clear');
		await stroke(editor, { x: WEST.x + 90_000, y: WEST.y }, 20_000);
		await derived(editor);
		expect(await holderAt(editor, { x: WEST.x + 90_000, y: WEST.y })).toEqual([]);
	});

	it('founds a new realm again once the one worked on is let go of', async () => {
		const editor = await world();
		const arendor = await realm(editor, WEST, 'Arendor');
		editor.polityMode = 'add';
		const belmark = await realm(editor, EAST, 'Belmark');
		// Selecting another starts afresh: what Add was chosen for is no longer in hand.
		expect(editor.polityMode).toBe('new');
		editor.polityMode = 'add';
		editor.select(arendor);
		expect(editor.polityMode).toBe('new');
		expect(belmark).not.toBe(arendor);
	});
});

describe('realms among what is named', () => {
	it('is what a pointer is over, under an area painted there and over the land', async () => {
		const editor = await world();
		const arendor = await realm(editor, WEST, 'Arendor');
		editor.tool = 'zone';
		editor.stroke(AREA, [square(WEST, 40_000)], CORRIDOR_M);
		editor.commitName('Greyfield');
		await derived(editor);
		const greyfield = editor.selectedId;
		editor.tool = 'select';
		editor.select(undefined);
		await click(editor, WEST);
		expect(editor.selectedId).toBe(greyfield);
		// A second click goes to what lies under it: the realm that holds the ground.
		await click(editor, WEST);
		expect(editor.selectedId).toBe(arendor);
		// Beside the area the realm is the uppermost thing named.
		editor.select(undefined);
		await click(editor, { x: WEST.x + 80_000, y: WEST.y });
		expect(editor.selectedId).toBe(arendor);
	});

	it('lets its name be put anywhere on its own land, as one undo step, and nowhere else', async () => {
		const editor = await world();
		const arendor = await realm(editor, WEST, 'Arendor');
		editor.tool = 'select';
		const put = { x: WEST.x + 70_000, y: WEST.y - 60_000 };
		const undoable = editor.world.session.undo.undoStack.length;
		await editor.placeAt(arendor, editor.pageOf(put));
		await derived(editor);
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable + 1);
		expect(editor.places.get(arendor)).toMatchObject(put);
		// Off its land nothing changes.
		await editor.placeAt(arendor, editor.pageOf(EAST));
		await derived(editor);
		expect(editor.places.get(arendor)).toMatchObject(put);
		expect(editor.world.session.undo.undoStack).toHaveLength(undoable + 1);
	});

	it('lists a realm that holds no land as unplaced, and takes up its tool to paint land for it', async () => {
		const editor = await world();
		const arendor = await realm(editor, WEST, 'Arendor', 60_000);
		// Belmark is founded over all of Arendor's land.
		await realm(editor, WEST, 'Belmark', 90_000);
		const entity = editor.entity(arendor);
		expect(entity && editor.isUnplaced(entity)).toBe(true);
		expect(entity && editor.nounOfEntity(entity)).toBe('realm');
		editor.tool = 'select';
		editor.paintInto(arendor);
		expect([editor.tool, editor.selectedId, editor.polityMode]).toEqual(['polity', arendor, 'add']);
		await stroke(editor, WEST, 30_000);
		await derived(editor);
		expect(entity && editor.isUnplaced(entity)).toBe(false);
		expect(await holderAt(editor, WEST)).toEqual([arendor]);
	});

	it('gives a realm’s land to no one when its name is removed, and all of it back on undo', async () => {
		const editor = await world();
		const arendor = await realm(editor, WEST, 'Arendor');
		editor.removeName(arendor);
		await derived(editor);
		expect(editor.entities).toEqual([]);
		expect(editor.polities).toEqual([]);
		expect(await holderAt(editor, WEST)).toEqual([]);
		expect(editor.scene?.items.some((item) => item.realms)).toBe(false);
		editor.undo();
		await derived(editor);
		expect(await holderAt(editor, WEST)).toEqual([arendor]);
	});

	it('is selected and never changed where the world is only viewed', async () => {
		const editor = await world();
		const arendor = await realm(editor, WEST, 'Arendor');
		editor.select(undefined);
		editor.stage = 'view';
		const before = editor.revision;
		editor.stroke(REALM, [square(EAST, REALM_HALF_M)], CORRIDOR_M);
		editor.paintInto(arendor);
		await editor.placeAt(arendor, editor.pageOf({ x: WEST.x + 50_000, y: WEST.y }));
		editor.removeName(arendor);
		expect(editor.revision).toBe(before);
		expect(editor.naming).toBeUndefined();
		expect([editor.stage, editor.tool]).toEqual(['view', 'select']);
		await click(editor, WEST);
		expect(editor.selectedId).toBe(arendor);
	});
});

describe('realms in the editor’s panels', () => {
	const option = (name: string) => page.getByRole('radio', { name });

	it('offers New, Extend and Erase on the options bar, and says why Extend needs a realm selected', async () => {
		const editor = await world();
		render(EditorPart, { component: ToolOptions, editor });
		await expect.element(page.getByRole('group', { name: 'What a stroke does' })).toBeVisible();
		await expect.element(option('New')).toBeChecked();
		await expect.element(option('Extend')).toHaveAttribute('aria-disabled', 'true');
		await expect.element(option('Erase')).not.toHaveAttribute('aria-disabled');
		expect((await axe.run(document.body)).violations).toEqual([]);
		const whyNot = page.getByText(/Select a realm first/);
		await option('Extend').hover();
		await expect.element(whyNot.first()).toBeVisible();
		await option('Extend').unhover();
		await expect.element(whyNot.first()).not.toBeInTheDocument();
		await option('Erase').click();
		expect(editor.polityMode).toBe('clear');
		await expect.element(option('Erase')).toBeChecked();
		// With a realm selected Add is in reach, and says what it does in the pack's own word.
		await option('New').click();
		await realm(editor, WEST, 'Arendor');
		await expect.element(option('Extend')).not.toHaveAttribute('aria-disabled');
		const what = page.getByText(/Paint more land for the selected realm/);
		await option('Extend').hover();
		await expect.element(what.first()).toBeVisible();
		await option('Extend').unhover();
		await expect.element(what.first()).not.toBeInTheDocument();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('lists realms under a heading of their own in the outline, and offers to paint land for one that holds none', async () => {
		const editor = await world();
		const arendor = await realm(editor, WEST, 'Arendor', 60_000);
		await realm(editor, EAST, 'Belmark', 60_000);
		render(EditorPart, { component: OutlinePanel, editor });
		const group = page.getByRole('region', { name: 'Realms' });
		await expect.element(group).toBeVisible();
		await expect.element(group.getByRole('button', { name: /^Arendor/ })).toBeVisible();
		// What it is goes unsaid where its heading says it: a realm under Realms.
		expect(group.getByText('Realm', { exact: true }).elements()).toEqual([]);
		expect((await axe.run(document.body)).violations).toEqual([]);
		// Belmark takes all of Arendor's land: Arendor is listed with nothing to name.
		editor.select(editor.entities.find(({ name }) => name === 'Belmark')?.id);
		editor.polityMode = 'add';
		await stroke(editor, WEST, 90_000);
		await derived(editor);
		const unplaced = page.getByRole('region', { name: 'Unplaced' });
		await expect.element(unplaced.getByText('Arendor')).toBeVisible();
		await expect.element(unplaced.getByText('The realm is no longer on the map.')).toBeVisible();
		await unplaced.getByRole('button', { name: 'Paint ground for Arendor' }).click();
		expect([editor.tool, editor.selectedId, editor.polityMode]).toEqual(['polity', arendor, 'add']);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});

/** The square of land the tests paint is roughened at its edge: this far in, a point is ashore. */
describe('the tests’ own ground', () => {
	it('is land well inside what was painted', async () => {
		const editor = await world();
		await realm(editor, { x: LAND_HALF_M - WELL_ASHORE_M, y: 0 }, 'Edge', 30_000);
		expect(editor.entities.every((entity) => !editor.isUnplaced(entity))).toBe(true);
	});
});
