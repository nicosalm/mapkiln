import type { Found } from '@map/engine';
import { GLYPH_STRIDE, type LabelItem } from '@map/scene';
import type { FaceId } from '@map/text';
import { describe, expect, it } from 'vitest';
import { labelOf } from '../testing/labels';
import { immediateEngine, testWorld } from '../testing/test-world';
import { REVEAL_MARGIN_PX } from './config';
import { Editor } from './editor.svelte';
import { faces } from './faces';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const FOREST = { layer: 'cover', value: 'forest' } as const;
const CLEAR_COVER = { layer: 'cover', value: null } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const FOREST_HALF_M = 60_000;
const WEST = { x: -150_000, y: 0 };
const EAST = { x: 150_000, y: 0 };
const BARE = { x: 0, y: 250_000 };
const OPEN_SEA = { x: 2_500_000, y: 0 };
/** A point of the land near its corner, far from its middle. */
const CORNER = { x: 300_000, y: 300_000 };
/** Close enough that the canvas shows a part of the land only. */
const CLOSE = 16;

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

/**
 * A land with a forest in its west, shown in the stage where things are named. No rain falls
 * on it unless asked for, so no river runs through what a test points at.
 */
async function world({ rain = false } = {}): Promise<Editor> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	if (!rain) editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.paint(FOREST, [square(WEST, FOREST_HALF_M)], CORRIDOR_M);
	editor.stage = 'places';
	await derived(editor);
	return editor;
}

/** Clicks on the map where a point of the ground is drawn. */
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

/** The middle of a label's middle glyph on the page: halfway along its advance, half its capitals up. */
function glyphMiddle(label: LabelItem, editor: Editor): Point {
	const face = editor.faces?.get(label.face as FaceId);
	const scale = label.emM / (face?.unitsPerEm ?? 1);
	const at = Math.floor(label.glyphs.length / GLYPH_STRIDE / 2) * GLYPH_STRIDE;
	const glyph = label.glyphs[at] ?? 0;
	const along = ((face?.advance(glyph) ?? 0) * scale) / 2;
	const up = ((face?.capHeight ?? 0) * scale) / 2;
	const ux = label.glyphs[at + 3] ?? 1;
	const uy = label.glyphs[at + 4] ?? 0;
	const drawnY = label.y - label.heightM * (editor.scene?.terrain.liftPerM ?? 0);
	return {
		x: label.x + (label.glyphs[at + 1] ?? 0) + along * ux + up * uy,
		y: drawnY + (label.glyphs[at + 2] ?? 0) + along * uy - up * ux,
	};
}

const nouns = (editor: Editor) =>
	editor.naming && 'candidates' in editor.naming
		? editor.naming.candidates.map(({ thing }) => thing.type)
		: undefined;

describe('stages', () => {
	it('opens in Terrain with the land brush, and goes to the stage of a tool taken up', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		expect(editor.stage).toBe('terrain');
		expect(editor.tool).toBe('land');
		editor.tool = 'select';
		expect(editor.stage).toBe('places');
		editor.tool = 'cover';
		expect(editor.stage).toBe('terrain');
	});

	it('keeps a tool that belongs to no stage where it is', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.stage = 'places';
		editor.tool = 'pan';
		expect(editor.stage).toBe('places');
		editor.tool = 'measure';
		expect(editor.stage).toBe('places');
	});

	it('comes back to the tool a stage was last used with', () => {
		const editor = new Editor(testWorld(), immediateEngine);
		editor.tool = 'relief';
		editor.stage = 'places';
		expect(editor.tool).toBe('select');
		editor.tool = 'pan';
		editor.stage = 'terrain';
		expect(editor.tool).toBe('relief');
		editor.stage = 'places';
		expect(editor.tool).toBe('select');
	});

	it('lets go of what was pointed at, typed and placed when the stage is left', async () => {
		const editor = await world();
		const id = await name(editor, WEST, 'Greywood');
		editor.startPlacing(id);
		await click(editor, BARE);
		editor.placingId = id;
		editor.pointAt(editor.pageOf(BARE));
		await expect.poll(() => editor.pointed).toBeDefined();
		editor.rename(id);
		editor.stage = 'terrain';
		expect(editor.pointed).toBeUndefined();
		expect(editor.naming).toBeUndefined();
		expect(editor.placingId).toBeUndefined();
		// What was selected stays so: it is still the name on the map.
		expect(editor.selectedId).toBe(id);
	});
});

describe('naming by pointing', () => {
	it('offers a name for what a click finds, gives it as one undo step, and selects it', async () => {
		const editor = await world();
		await click(editor, BARE);
		expect(nouns(editor)).toEqual(['landmass']);
		expect(editor.entities).toEqual([]);
		editor.commitName('  Aldmark ');
		expect(editor.naming).toBeUndefined();
		expect(editor.entities).toMatchObject([{ type: 'landmass', name: 'Aldmark' }]);
		expect(editor.selectedId).toBe(editor.entities[0]?.id);
		await derived(editor);
		expect(editor.places.get(editor.selectedId ?? '')?.thing).toEqual({ type: 'landmass' });
		editor.undo();
		expect(editor.entities).toEqual([]);
		expect(editor.selectedId).toBeUndefined();
	});

	it('offers every unnamed thing under the click, uppermost first, and names the one chosen', async () => {
		const editor = await world();
		await click(editor, WEST);
		expect(nouns(editor)).toEqual(['cover-area', 'landmass']);
		expect(editor.namingAt).toMatchObject(WEST);
		editor.chooseCandidate(1);
		editor.commitName('Aldmark');
		expect(editor.entities).toMatchObject([{ type: 'landmass', name: 'Aldmark' }]);
		await derived(editor);
		// The land has its name: only the forest is still to be named there.
		await click(editor, WEST);
		expect(nouns(editor)).toEqual(['cover-area']);
	});

	it('names the sea and tells it from the land', async () => {
		const editor = await world();
		const id = await name(editor, OPEN_SEA, 'The Sundering Sea');
		expect(editor.entity(id)).toMatchObject({ type: 'water-body', ...OPEN_SEA });
		expect(editor.places.get(id)?.thing).toEqual({ type: 'water-body', body: 'sea' });
		expect(editor.nounOfEntity(editor.entities[0] ?? ({} as never))).toBe('sea');
	});

	it('gives no name for nothing typed, and none once the typing is given up', async () => {
		const editor = await world();
		await click(editor, BARE);
		editor.commitName('   ');
		expect(editor.entities).toEqual([]);
		expect(editor.naming).toBeUndefined();
		await click(editor, BARE);
		editor.cancelNaming();
		editor.commitName('Aldmark');
		expect(editor.entities).toEqual([]);
	});

	it('names a river by its water, and lists the name as unplaced when the river runs dry', async () => {
		const editor = await world({ rain: true });
		const SPAN = 7;
		const STEP_M = 50_000;
		let river: Found | undefined;
		for (let k = 0; k < SPAN * SPAN && !river; k++) {
			const x = ((k % SPAN) - (SPAN - 1) / 2) * STEP_M;
			const y = (Math.floor(k / SPAN) - (SPAN - 1) / 2) * STEP_M;
			const pointing = { reachM: STEP_M / 2, stepM: STEP_M, only: 'watercourse' } as const;
			[river] = await immediateEngine.pick(editor.world.summary.id, x, y, pointing);
		}
		if (!river) throw new Error('No river on the land');
		// A click beside the water still means the river, and the name holds on to its course.
		await click(editor, { x: river.x, y: river.y });
		expect(nouns(editor)?.[0]).toBe('watercourse');
		editor.commitName('Anduin');
		await derived(editor);
		const [anduin] = editor.entities;
		expect(anduin).toMatchObject({ type: 'watercourse', name: 'Anduin' });
		expect(editor.places.get(anduin?.id ?? '')?.thing).toEqual({ type: 'watercourse' });
		expect(editor.nounOfEntity(anduin ?? ({} as never))).toBe('river');
		editor.setSetting('weather.rain', 0);
		await derived(editor);
		expect(editor.unplaced.map((entity) => entity.name)).toEqual(['Anduin']);
	});

	it('sets a river’s name along its course, which a click selects it by and renaming hides', async () => {
		const editor = await world({ rain: true });
		editor.faces = await faces(editor.typeface);
		const SPAN = 7;
		const STEP_M = 50_000;
		let river: Found | undefined;
		for (let k = 0; k < SPAN * SPAN && !river; k++) {
			const x = ((k % SPAN) - (SPAN - 1) / 2) * STEP_M;
			const y = (Math.floor(k / SPAN) - (SPAN - 1) / 2) * STEP_M;
			const pointing = { reachM: STEP_M / 2, stepM: STEP_M, only: 'watercourse' } as const;
			[river] = await immediateEngine.pick(editor.world.summary.id, x, y, pointing);
		}
		if (!river) throw new Error('No river on the land');
		await click(editor, { x: river.x, y: river.y });
		editor.commitName('Ise');
		await derived(editor);
		const id = editor.selectedId ?? '';
		const label = editor.scene?.labels?.find(({ provenance }) => provenance[0] === id);
		expect(label).toMatchObject({ text: 'Ise', color: 'river-ink' });
		// A point inside the ink of its middle glyph.
		const on = label ? glyphMiddle(label, editor) : { x: 0, y: 0 };
		expect(editor.labelAt(on)?.provenance).toEqual([id]);
		editor.select(undefined);
		await editor.clickAt(on);
		expect(editor.selectedId).toBe(id);
		editor.rename(id);
		expect(editor.hiddenLabels.has(id)).toBe(true);
		expect(editor.labelAt(on)).toBeUndefined();
		editor.cancelNaming();
		expect(editor.labelAt(on)?.provenance).toEqual([id]);
	});

	it('selects what has a name, and goes to what lies under it on the next click', async () => {
		const editor = await world();
		const forest = await name(editor, WEST, 'Greywood');
		editor.select(undefined);
		await click(editor, WEST);
		expect(editor.selectedId).toBe(forest);
		expect(editor.naming).toBeUndefined();
		// The same spot again: the land under the forest, which has no name yet.
		await click(editor, WEST);
		expect(nouns(editor)).toEqual(['landmass']);
		editor.commitName('Aldmark');
		await derived(editor);
		const land = editor.selectedId;
		// With both named, clicks there go from one to the other.
		await click(editor, WEST);
		expect(editor.selectedId).toBe(forest);
		await click(editor, WEST);
		expect(editor.selectedId).toBe(land);
	});

	it('keeps a forest’s name when another forest is painted into it', async () => {
		const editor = await world();
		const greywood = await name(editor, WEST, 'Greywood');
		editor.paint(FOREST, [square(EAST, FOREST_HALF_M)], CORRIDOR_M);
		await derived(editor);
		const other = await name(editor, EAST, 'Eastwood');
		// A stroke across the gap makes one forest of the two.
		editor.paint(FOREST, [square({ x: 0, y: 0 }, FOREST_HALF_M * 2)], CORRIDOR_M);
		await derived(editor);
		expect(editor.unplaced).toEqual([]);
		for (const [id, at] of [
			[greywood, WEST],
			[other, EAST],
		] as const) {
			expect(editor.places.get(id)).toMatchObject({
				...at,
				thing: { type: 'cover-area', classId: 'forest' },
			});
		}
		// In the one forest, a click finds the name whose seed lies nearer.
		editor.select(undefined);
		await click(editor, { x: -40_000, y: 0 });
		expect(editor.selectedId).toBe(greywood);
		editor.select(undefined);
		await click(editor, { x: 40_000, y: 0 });
		expect(editor.selectedId).toBe(other);
	});

	it('lists a name as unplaced once its forest is cleared, and places it on another with a click', async () => {
		const editor = await world();
		const id = await name(editor, WEST, 'Greywood');
		editor.paint(FOREST, [square(EAST, FOREST_HALF_M)], CORRIDOR_M);
		editor.paint(CLEAR_COVER, [square(WEST, FOREST_HALF_M * 2)], CORRIDOR_M);
		await derived(editor);
		expect(editor.unplaced.map((entity) => entity.name)).toEqual(['Greywood']);
		expect(editor.nounOfEntity(editor.unplaced[0] ?? ({} as never))).toBe('cover');
		editor.startPlacing(id);
		expect(editor.stage).toBe('places');
		// Bare land is no place for a forest's name: the click does nothing.
		await click(editor, BARE);
		expect(editor.placingId).toBe(id);
		expect(editor.entity(id)).toMatchObject(WEST);
		await click(editor, EAST);
		expect(editor.placingId).toBeUndefined();
		expect(editor.entity(id)).toMatchObject(EAST);
		await derived(editor);
		expect(editor.unplaced).toEqual([]);
		// The clearing is undone: the name is where it was pointed last, and placed.
		editor.undo();
		expect(editor.entity(id)).toMatchObject(WEST);
	});

	it('is placed again when its forest comes back by an undo', async () => {
		const editor = await world();
		await name(editor, WEST, 'Greywood');
		editor.paint(CLEAR_COVER, [square(WEST, FOREST_HALF_M * 2)], CORRIDOR_M);
		await derived(editor);
		expect(editor.unplaced).toHaveLength(1);
		editor.undo();
		await derived(editor);
		expect(editor.unplaced).toEqual([]);
	});

	it('renames and removes the selected name, each as one undo step', async () => {
		const editor = await world();
		const id = await name(editor, WEST, 'Greywood');
		editor.rename();
		expect(editor.naming).toEqual({ entityId: id });
		expect(editor.namingAt).toMatchObject(WEST);
		editor.commitName('Mirkwood');
		expect(editor.entity(id)?.name).toBe('Mirkwood');
		editor.removeName();
		expect(editor.entities).toEqual([]);
		expect(editor.selectedId).toBeUndefined();
		editor.undo();
		expect(editor.entity(id)?.name).toBe('Mirkwood');
		editor.undo();
		expect(editor.entity(id)?.name).toBe('Greywood');
	});

	it('forgets what was selected, typed or placed when an undo takes its name away', async () => {
		const editor = await world();
		const id = await name(editor, WEST, 'Greywood');
		editor.startPlacing(id);
		editor.rename(id);
		editor.undo();
		expect(editor.entities).toEqual([]);
		expect(editor.selectedId).toBeUndefined();
		expect(editor.naming).toBeUndefined();
		expect(editor.placingId).toBeUndefined();
	});

	it('says what the pointer is over, and nothing once it has left', async () => {
		const editor = await world();
		const id = await name(editor, WEST, 'Greywood');
		editor.pointAt(editor.pageOf(WEST));
		await expect.poll(() => editor.pointed?.found[0]?.entityId).toBe(id);
		editor.pointAt(editor.pageOf(BARE));
		await expect.poll(() => editor.pointed?.found[0]?.thing).toEqual({ type: 'landmass' });
		editor.pointAt(undefined);
		expect(editor.pointed).toBeUndefined();
	});

	it('outlines what is selected and what is pointed at, where they are drawn on the page', async () => {
		const editor = await world();
		const id = await name(editor, WEST, 'Greywood');
		await editor.outlineSelected();
		expect(editor.outlines).toHaveLength(1);
		const [selected] = editor.outlines;
		expect(selected?.chosen).toBe(true);
		const ring = selected?.rings[0] ?? new Float64Array();
		// The forest's outline, lifted up the page with the ground it stands on.
		const xs = Array.from(ring).filter((_, k) => k % 2 === 0);
		expect(Math.min(...xs)).toBeCloseTo(WEST.x - FOREST_HALF_M, -4);
		expect(Math.max(...xs)).toBeCloseTo(WEST.x + FOREST_HALF_M, -4);
		const lift = editor.pageOf(WEST).y - WEST.y;
		expect(lift).toBeLessThan(0);
		// Pointing at the same forest adds nothing; at the land beside it, a second outline.
		editor.pointAt(editor.pageOf(WEST));
		await expect.poll(() => editor.pointed?.found[0]?.entityId).toBe(id);
		expect(editor.outlines).toHaveLength(1);
		editor.pointAt(editor.pageOf(BARE));
		await expect.poll(() => editor.outlines.length).toBe(2);
		expect(editor.outlines.map(({ chosen }) => chosen)).toEqual([false, true]);
	});

	it('brings a name into view when it is revealed, and leaves the view when it is in sight', async () => {
		const editor = await world();
		const id = await name(editor, WEST, 'Greywood');
		const before = editor.view;
		editor.reveal(id);
		expect(editor.view).toBe(before);
		editor.view = { ...before, centerX: 3_000_000, magnification: 8 };
		editor.reveal(id);
		expect(editor.view.centerX).toBeCloseTo(WEST.x, -3);
		expect(editor.selectedId).toBe(id);
	});

	// Regression: the names whose labels are hidden were a new set at every read, and one that
	// followed whatever a settlement in hand would be put as: every move of the pointer told
	// the canvas they had changed, and it laid every label out for drawing again.
	it('hides the same names as the very same set, wherever the pointer goes meanwhile', async () => {
		const editor = await world();
		const id = await name(editor, BARE, 'Aldmark');
		const none = editor.hiddenLabels;
		expect(none.size).toBe(0);
		editor.aimPoint(editor.pageOf(EAST));
		await expect.poll(() => editor.pointGhost?.at).toEqual(EAST);
		expect(editor.hiddenLabels).toBe(none);
		editor.rename(id);
		const hidden = editor.hiddenLabels;
		expect([...hidden]).toEqual([id]);
		editor.aimPoint(editor.pageOf(BARE));
		await expect.poll(() => editor.pointGhost?.at).toEqual(BARE);
		expect(editor.hiddenLabels).toBe(hidden);
	});

	// Regression: another name is typed over the label, and a label may lie far from where its
	// name holds on (a land's holds the middle of its land, wherever its seed lies). Renamed
	// from its row in the outline, such a name was typed in a field off the canvas.
	it('brings a name’s label into view when another name is typed for it', async () => {
		const editor = await world();
		const id = await name(editor, CORNER, 'Aldmark');
		const label = labelOf(editor, id);
		if (!label) throw new Error('Aldmark has no label');
		const { widthPx, heightPx } = editor.viewport;
		const onCanvas = ({ x, y }: Point, margin: number) =>
			x >= margin && x <= widthPx - margin && y >= margin && y <= heightPx - margin;
		editor.view = { ...editor.view, magnification: CLOSE };
		// As its row's pencil does: the name is brought into view where it holds on, and renamed.
		editor.reveal(id);
		expect(onCanvas(editor.screenOf(CORNER), REVEAL_MARGIN_PX)).toBe(true);
		expect(onCanvas(editor.labelMiddle(label), 0)).toBe(false);
		editor.rename(id);
		expect(editor.renamedLabel).toBe(label);
		expect(onCanvas(editor.labelMiddle(label), REVEAL_MARGIN_PX)).toBe(true);
		// A name whose label is in sight is renamed where the map is.
		editor.cancelNaming();
		const before = editor.view;
		editor.rename(id);
		expect(editor.view).toBe(before);
	});
});
