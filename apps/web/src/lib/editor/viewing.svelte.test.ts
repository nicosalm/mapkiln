import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { encodeStateAsUpdate } from 'yjs';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import { stageById } from './stages';
import { stagePoints, toolById, toolHint, toolsOf } from './tools';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const FOREST = { layer: 'cover', value: 'forest' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const FOREST_HALF_M = 60_000;
const PATCH_HALF_M = 50_000;
const WEST = { x: -150_000, y: 0 };
const BARE = { x: 0, y: 250_000 };
const OPEN_SEA = { x: 2_500_000, y: 0 };
/** Sequences of things asked of the editor: enough to meet every pair of them in a row. */
const SEQUENCES = 60;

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

function click(editor: Editor, ground: Point): Promise<void> {
	return editor.clickAt(editor.pageOf(ground));
}

async function name(editor: Editor, ground: Point, text: string): Promise<string> {
	await click(editor, ground);
	editor.commitName(text);
	await derived(editor);
	const id = editor.selectedId;
	if (!id) throw new Error(`Nothing was named ${text}`);
	return id;
}

/**
 * A rainless land, named Aldmere, with a forest in its west, named Greywood, and a sea with
 * no name: seen in the stage where the world is only viewed.
 */
async function viewed(): Promise<{ editor: Editor; forest: string; land: string }> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.paint(FOREST, [square(WEST, FOREST_HALF_M)], CORRIDOR_M);
	editor.stage = 'places';
	await derived(editor);
	const forest = await name(editor, WEST, 'Greywood');
	const land = await name(editor, BARE, 'Aldmere');
	editor.select(undefined);
	editor.stage = 'view';
	return { editor, forest, land };
}

/** Everything that changes a world from one of the other stages, and what else a key or a click asks. */
const ASKED: Record<string, (editor: Editor, at: Point) => void | Promise<void>> = {
	paint: (editor, at) => editor.paint(LAND, [square(at, PATCH_HALF_M)], CORRIDOR_M),
	clear: (editor, at) =>
		editor.paint({ layer: 'cover', value: null }, [square(at, PATCH_HALF_M)], CORRIDOR_M),
	setting: (editor) => editor.setSetting('weather.rain', 0.5),
	resetSetting: (editor) => editor.resetSetting('weather.rain'),
	color: (editor) => editor.toggleColor(),
	click: (editor, at) => click(editor, at),
	type: (editor) => editor.commitName('Nowhere'),
	rename: (editor) => {
		editor.rename(editor.entities[0]?.id);
		editor.commitName('Otherwood');
	},
	remove: (editor) => editor.removeName(editor.entities[0]?.id),
	place: async (editor, at) => {
		const id = editor.entities[0]?.id;
		if (!id) return;
		editor.startPlacing(id);
		await editor.placeAt(id, editor.pageOf(at));
	},
	undo: (editor) => editor.undo(),
	redo: (editor) => editor.redo(),
	brush: (editor) => {
		editor.tool = 'land';
	},
	select: (editor) => editor.select(editor.entities[0]?.id),
	escape: (editor) => editor.escape(),
};

describe('the View stage', () => {
	it('opens with the Select tool, beside the tools at hand in every stage', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		expect(editor.canEdit).toBe(true);
		editor.stage = 'view';
		expect(editor.tool).toBe('select');
		expect(editor.canEdit).toBe(false);
		expect(toolsOf('view').map(({ id }) => id)).toEqual(['select', 'pan', 'measure']);
		expect(stageById('view').viewOnly).toBe(true);
	});

	it('says of Select what it does there: it selects, and names nothing', () => {
		const select = toolById('select');
		expect(toolHint(select, 'places')).toBe(select.hint);
		expect(toolHint(select, 'view')).not.toBe(select.hint);
		expect(toolHint(select, 'view')).not.toMatch(/\bname it\b|change it/);
		// A tool with one thing to say says it in every stage.
		expect(toolHint(toolById('pan'), 'view')).toBe(toolById('pan').hint);
	});

	it('draws what is selected where a tool points at what is named, and not where the land is shaped', () => {
		expect(stagePoints('places')).toBe(true);
		expect(stagePoints('view')).toBe(true);
		expect(stagePoints('terrain')).toBe(false);
	});

	it('holds against the keys of other stages’ tools, and takes up its own', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.stage = 'view';
		for (const tool of ['land', 'water', 'relief', 'cover'] as const) {
			editor.tool = tool;
			expect(editor.stage).toBe('view');
			expect(editor.tool).toBe('select');
		}
		editor.tool = 'measure';
		expect([editor.stage, editor.tool]).toEqual(['view', 'measure']);
		editor.tool = 'select';
		expect([editor.stage, editor.tool]).toEqual(['view', 'select']);
	});

	it('is left by the switch alone, for a stage as it was, where a tool’s key goes where it did', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.tool = 'relief';
		editor.stage = 'view';
		editor.tool = 'pan';
		editor.stage = 'terrain';
		expect(editor.tool).toBe('relief');
		expect(editor.canEdit).toBe(true);
		// From a stage that changes the world, Select's key goes to where things are named.
		editor.tool = 'select';
		expect(editor.stage).toBe('places');
		editor.stage = 'view';
		expect(editor.tool).toBe('select');
	});

	it('changes nothing in the world, whatever is asked of the editor and in whatever order', async () => {
		const { editor } = await viewed();
		const { doc } = editor.world;
		const before = encodeStateAsUpdate(doc);
		const { revision, layers, entities, settings, style } = editor;
		const asked = fc.tuple(
			fc.constantFrom(...Object.keys(ASKED)),
			fc.constantFrom(WEST, BARE, OPEN_SEA),
		);
		await fc.assert(
			fc.asyncProperty(fc.array(asked, { minLength: 1, maxLength: 12 }), async (sequence) => {
				for (const [what, at] of sequence) await ASKED[what]?.(editor, at);
				expect(editor.stage).toBe('view');
				expect(editor.revision).toBe(revision);
				expect(editor.naming).toBeUndefined();
				expect(editor.placingId).toBeUndefined();
				expect(encodeStateAsUpdate(doc)).toEqual(before);
			}),
			{ numRuns: SEQUENCES },
		);
		expect(editor.layers).toBe(layers);
		expect(editor.entities).toBe(entities);
		expect(editor.settings).toBe(settings);
		expect(editor.style).toBe(style);
		// Left for a stage that changes the world, every one of them goes through again.
		editor.stage = 'places';
		editor.undo();
		expect(editor.revision).toBe(revision + 1);
	});

	it('points only at what has a name', async () => {
		const { editor, forest, land } = await viewed();
		const pointedAt = async (ground: Point) => {
			editor.pointAt(undefined);
			editor.pointAt(editor.pageOf(ground));
			await expect.poll(() => editor.pointed).toBeDefined();
			return editor.pointed?.found.map(({ entityId }) => entityId);
		};
		// The forest, then the land it stands on; the sea has no name, so nothing is there.
		expect(await pointedAt(WEST)).toEqual([forest, land]);
		expect(await pointedAt(BARE)).toEqual([land]);
		expect(await pointedAt(OPEN_SEA)).toEqual([]);
		// In the stage where things are named, the sea is there to be named.
		editor.stage = 'places';
		expect(await pointedAt(OPEN_SEA)).toEqual([undefined]);
	});

	it('selects a name on a click, goes to the one under it on the next, and lets go where nothing is named', async () => {
		const { editor, forest, land } = await viewed();
		await click(editor, WEST);
		expect(editor.selectedId).toBe(forest);
		await editor.outlineSelected();
		expect(editor.outlines.filter(({ chosen }) => chosen)).toHaveLength(1);
		await click(editor, WEST);
		expect(editor.selectedId).toBe(land);
		await click(editor, OPEN_SEA);
		expect(editor.selectedId).toBeUndefined();
		expect(editor.naming).toBeUndefined();
	});

	it('brings a name into view from the outline, as the stage where things are named does', async () => {
		const { editor, forest } = await viewed();
		const page = editor.pageOf(WEST);
		editor.view = { centerX: OPEN_SEA.x, centerY: OPEN_SEA.y, magnification: 16 };
		editor.reveal(forest);
		expect(editor.selectedId).toBe(forest);
		expect(editor.view.centerX).toBeCloseTo(page.x, 0);
		expect(editor.view.centerY).toBeCloseTo(page.y, 0);
	});
});
