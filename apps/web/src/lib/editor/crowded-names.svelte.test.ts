// The app's own styles: the bar over a name, the outline's marks and what takes a click are CSS.
import '../../routes/layout.css';
import { GLYPH_STRIDE, type LabelItem } from '@map/scene';
import type { FaceId } from '@map/text';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import OutlinePanel from './outline-panel.svelte';
import { type Point, screenToWorld, worldToScreen } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
/** Villages packed closer together than their names are long: some have no room for theirs. */
const PACKED = 9;
const PACKED_ROW = 3;
const PACKED_SPACING_M = 12_000;
/** Close enough that a name is many pixels across. */
const MAGNIFICATION = 8;
const DRAG_STEPS = 6;
const HALF = 0.5;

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

/** A land with villages packed on it, in Places with Select in hand, and one whose name has no room. */
async function packed(): Promise<{ editor: Editor; crowded: string }> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.tool = 'point';
	await derived(editor);
	// Close enough that each village is put on its own, not on the one beside it.
	const middle = editor.pageOf({ x: PACKED_SPACING_M, y: PACKED_SPACING_M });
	editor.view = { centerX: middle.x, centerY: middle.y, magnification: MAGNIFICATION };
	for (let k = 0; k < PACKED; k++) {
		const ground = {
			x: (k % PACKED_ROW) * PACKED_SPACING_M,
			y: Math.floor(k / PACKED_ROW) * PACKED_SPACING_M,
		};
		await editor.putPointAt(editor.pageOf(ground), true);
		editor.commitName(`Thistlewick ${k}`);
		await derived(editor);
	}
	editor.tool = 'select';
	editor.select(undefined);
	const crowded = [...editor.crowdedOut][0];
	if (!crowded) throw new Error('every village has room for its name');
	return { editor, crowded };
}

const canvas = () => page.getByRole('application', { name: 'Map canvas' });
const bar = () => page.getByRole('toolbar', { name: /^Name of the/ });

/** The middle of a glyph's ink of a label, in the canvas's own pixels. */
function glyphOf(editor: Editor, label: LabelItem, index: number): Point {
	const face = editor.faces?.get(label.face as FaceId);
	if (!face) throw new Error('no face for the label');
	const at = index * GLYPH_STRIDE;
	const scale = label.emM / face.unitsPerEm;
	const ink = face.box(label.glyphs[at] ?? 0);
	const liftPerM = editor.scene?.terrain.liftPerM ?? 0;
	return worldToScreen(
		{
			x: label.x + (label.glyphs[at + 1] ?? 0) + (ink.minX + ink.maxX) * HALF * scale,
			y:
				label.y -
				label.heightM * liftPerM +
				(label.glyphs[at + 2] ?? 0) -
				(ink.minY + ink.maxY) * HALF * scale,
		},
		editor.view,
		editor.bounds,
		editor.viewport,
	);
}

function pointer(type: string, at: Point): void {
	const host = canvas().element();
	const { left, top } = host.getBoundingClientRect();
	host.dispatchEvent(
		new PointerEvent(type, {
			pointerId: 1,
			button: 0,
			bubbles: true,
			clientX: left + at.x,
			clientY: top + at.y,
		}),
	);
}

function drag(from: Point, to: Point): void {
	pointer('pointerdown', from);
	for (let step = 1; step <= DRAG_STEPS; step++) {
		pointer('pointermove', {
			x: from.x + ((to.x - from.x) * step) / DRAG_STEPS,
			y: from.y + ((to.y - from.y) * step) / DRAG_STEPS,
		});
	}
	pointer('pointerup', to);
}

async function onCanvas(editor: Editor): Promise<void> {
	render(EditorPart, { component: CanvasPart, editor });
	const host = canvas().element().getBoundingClientRect();
	await expect.poll(() => editor.viewport.widthPx).toBe(host.width);
	await derived(editor);
}

describe('a name the map has no room for', () => {
	it('shows faded where it would stand put by hand while selected, the bar over it, and is put there by a drag, as one undo step', async () => {
		const { editor, crowded } = await packed();
		await onCanvas(editor);
		expect(editor.nameLabel(crowded)).toBeUndefined();
		editor.select(crowded);
		await expect.poll(() => editor.crowdedLabels.length).toBe(1);
		await expect.element(bar()).toBeVisible();
		const [shown] = editor.crowdedLabels;
		if (!shown) throw new Error('no faded name');
		// A letter of it clear of every mark: a press on a mark takes the settlement along.
		const pageOfScreen = (at: Point) =>
			screenToWorld(at, editor.view, editor.bounds, editor.viewport);
		const letters = Array.from({ length: shown.glyphs.length / GLYPH_STRIDE }, (_, k) =>
			glyphOf(editor, shown, k),
		);
		const from = letters.find((at) => !editor.markAt(pageOfScreen(at), false));
		if (!from) throw new Error('every letter lies over a mark');
		expect(editor.labelAt(pageOfScreen(from))).toBe(shown);
		const steps = editor.world.session.undo.undoStack.length;
		const NUDGE_PX = 12;
		drag(from, { x: from.x, y: from.y + NUDGE_PX });
		await expect.poll(() => editor.labelOf(crowded)?.held).toBeDefined();
		await derived(editor);
		expect(editor.world.session.undo.undoStack).toHaveLength(steps + 1);
		expect(editor.crowdedOut.has(crowded)).toBe(false);
		expect(editor.nameLabel(crowded)).toBeDefined();
		expect(editor.crowdedLabels).toEqual([]);
	});

	it('shows nothing faded in View, or with another tool in hand', async () => {
		const { editor, crowded } = await packed();
		editor.select(crowded);
		await editor.findCrowded();
		expect(editor.crowdedLabels).toHaveLength(1);
		editor.stage = 'view';
		expect(editor.crowdedLabels).toEqual([]);
		editor.stage = 'places';
		editor.tool = 'point';
		expect(editor.crowdedLabels).toEqual([]);
	});
});

describe('the outline’s marks on a name not on the map', () => {
	it('say a name has no room, or is hidden, to those who edit, and nothing in View', async () => {
		const { editor } = await packed();
		const hidden = editor.entities.find(({ id }) => editor.nameLabel(id));
		if (!hidden) throw new Error('no name on the map to hide');
		editor.hideName(hidden.id, true);
		await derived(editor);
		// Told after the hiding: a name hidden leaves room another may take.
		const crowded = [...editor.crowdedOut][0];
		if (!crowded) throw new Error('every village has room for its name');
		render(EditorPart, { component: OutlinePanel, editor });
		const row = (id: string) =>
			page.getByRole('button', { name: new RegExp(`^${editor.entity(id)?.name}`) });
		await expect.element(row(crowded)).toHaveAccessibleName(/no room on the map/);
		await expect.element(row(hidden.id)).toHaveAccessibleName(/name hidden/);
		expect((await axe.run(document.body)).violations).toEqual([]);
		editor.stage = 'view';
		await expect.element(row(crowded)).not.toHaveAccessibleName(/no room on the map/);
		await expect.element(row(hidden.id)).not.toHaveAccessibleName(/name hidden/);
	});
});
