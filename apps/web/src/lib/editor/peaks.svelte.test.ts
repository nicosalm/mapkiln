// The app's own styles: the bar over a peak, and what takes a click, is CSS.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import { VOLCANO } from './peak-editing.svelte';
import { NAME_SCALES, nextScale } from './sizes';
import { timesOf } from './times';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const MOUNTAINS = { layer: 'relief', value: 'mountains' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const RANGE_HALF_M = 150_000;
/** Close enough that a peak is many pixels across. */
const MAGNIFICATION = 4;
/** A press that travels farther than a click may, in pixels, in steps. */
const DRAG_STEPS = 6;
/** How far a peak is dragged, as a share of how far its foot reaches. */
const DRAGGED_OF_FOOT = 0.5;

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

/** A land with a range on it, in Terrain with the Peak tool in hand, the range in view. */
async function world(rangeHalfM = RANGE_HALF_M): Promise<Editor> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.paint(MOUNTAINS, [square({ x: 0, y: 0 }, rangeHalfM)], CORRIDOR_M);
	await derived(editor);
	editor.tool = 'peak';
	editor.view = { centerX: 0, centerY: 0, magnification: MAGNIFICATION };
	return editor;
}

/** Selects the peak at the middle of the range. */
async function selectMiddle(editor: Editor) {
	await editor.peaks.click(editor.pageOf({ x: 0, y: 0 }));
	const peak = editor.peaks.selected;
	if (!peak) throw new Error('No peak stands at the middle of the range');
	return peak;
}

const canvas = () => page.getByRole('application', { name: 'Map canvas' });
const bar = () => page.getByRole('toolbar', { name: 'Peak' });
const control = (name: string) => bar().getByRole('button', { name, exact: true });

/** A pointer event of the mouse at a point of the canvas, in pixels from its corner. */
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

/** The canvas, inside what the root layout puts round every page. */
async function onCanvas(editor: Editor): Promise<void> {
	render(EditorPart, { component: CanvasPart, editor });
	const host = canvas().element().getBoundingClientRect();
	await expect.poll(() => editor.viewport.widthPx).toBe(host.width);
	await derived(editor);
}

describe('the Peak tool', () => {
	it('selects the peak a click is on, outlines the round of its foot, and lets it go with Escape', async () => {
		const editor = await world();
		const peak = await selectMiddle(editor);
		const [outline] = editor.peaks.outlines;
		expect(outline?.chosen).toBe(true);
		expect(outline?.rings).toHaveLength(1);
		expect(editor.escape()).toBe(true);
		expect(editor.peaks.selected).toBeUndefined();
		// Off the range, a click lets go of the peak selected.
		await editor.peaks.click(editor.pageOf({ x: peak.x, y: peak.y }));
		expect(editor.peaks.selected?.id).toBe(peak.id);
		await editor.peaks.click(editor.pageOf({ x: LAND_HALF_M * 0.9, y: 0 }));
		expect(editor.peaks.selected).toBeUndefined();
	});

	it('moves a peak by a drag on the canvas, as one undo step, and the map shows it where it was let go', async () => {
		const editor = await world();
		await onCanvas(editor);
		const peak = await selectMiddle(editor);
		const from = editor.screenOf({ x: peak.x, y: peak.y });
		editor.peaks.aim(editor.pageOf({ x: peak.x, y: peak.y }));
		await expect.poll(() => editor.peaks.pointed?.id).toBe(peak.id);
		const byM = peak.footM * DRAGGED_OF_FOOT;
		const to = editor.screenOf({ x: peak.x + byM, y: peak.y });
		const steps = editor.world.session.undo.undoStack.length;
		pointer('pointerdown', from);
		for (let step = 1; step <= DRAG_STEPS; step++) {
			pointer('pointermove', { x: from.x + ((to.x - from.x) * step) / DRAG_STEPS, y: from.y });
		}
		expect(editor.peaks.draggedTo?.x).toBeGreaterThan(peak.x);
		pointer('pointerup', to);
		expect(editor.world.session.undo.undoStack).toHaveLength(steps + 1);
		const offset = editor.peakPatches[peak.id]?.offsetM;
		expect(offset?.x).toBeGreaterThan(0);
		await derived(editor);
		await expect.poll(() => editor.peaks.selected?.x).toBeCloseTo(peak.x + (offset?.x ?? 0));
		editor.undo();
		await derived(editor);
		expect(editor.peakPatches[peak.id]).toBeUndefined();
	});

	it('takes a peak off the map, sets it larger and smaller, makes it a volcano and lets it be again, from its bar', async () => {
		const editor = await world();
		await onCanvas(editor);
		const peak = await selectMiddle(editor);
		await expect.element(bar()).toBeVisible();
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		expect((await axe.run(document.body)).violations).toEqual([]);
		await expect.element(control('Reset peak')).toBeDisabled();
		control('Larger peak').element().focus();
		await userEvent.keyboard('{Enter}');
		expect(editor.peakPatches[peak.id]?.scale).toBe(NAME_SCALES[NAME_SCALES.indexOf(1) + 1]);
		await expect.poll(() => bar().element().textContent).toMatch(/1\.2×/);
		control('Volcano').element().focus();
		await userEvent.keyboard('{Enter}');
		expect(editor.peakPatches[peak.id]?.shape).toBe(VOLCANO);
		await expect.element(control('Volcano')).toHaveAttribute('aria-pressed', 'true');
		await expect.element(control('Reset peak')).toBeEnabled();
		control('Reset peak').element().focus();
		await userEvent.keyboard('{Enter}');
		expect(editor.peakPatches[peak.id]).toBeUndefined();
		control('Remove peak').element().focus();
		await userEvent.keyboard('{Enter}');
		expect(editor.peakPatches[peak.id]).toEqual({ removed: true });
		expect(editor.peaks.selected).toBeUndefined();
		await derived(editor);
		await editor.peaks.click(editor.pageOf({ x: peak.x, y: peak.y }));
		expect(editor.peaks.selected?.id).not.toBe(peak.id);
	});

	it('answers the bar’s keys on the selected peak, and Delete takes it off the map', async () => {
		const editor = await world();
		const peak = await selectMiddle(editor);
		editor.resizeBar(-1);
		expect(editor.peakPatches[peak.id]?.scale).toBe(NAME_SCALES[NAME_SCALES.indexOf(1) - 1]);
		editor.resizeBar(0);
		editor.toggleBarShape();
		expect(editor.peakPatches[peak.id]).toEqual({ shape: VOLCANO });
		editor.resetBar();
		expect(editor.peakPatches[peak.id]).toBeUndefined();
		editor.removeSelected();
		expect(editor.peakPatches[peak.id]).toEqual({ removed: true });
	});

	it('lets go of what it pointed at and selected when another tool is taken up', async () => {
		const editor = await world();
		await selectMiddle(editor);
		editor.tool = 'land';
		expect(editor.peaks.selected).toBeUndefined();
		expect(editor.peaks.outlines).toEqual([]);
		expect(editor.barPeak).toBeUndefined();
	});

	/** A patch of mountains small enough that its peaks are among the smallest a range makes. */
	const PATCH_HALF_M = 25_000;

	it('grows the peak of a small patch of mountains past twice its size, step by step, to as large as it may grow', async () => {
		const editor = await world(PATCH_HALF_M);
		await onCanvas(editor);
		const peak = await selectMiddle(editor);
		expect(peak.mostScale).toBeGreaterThan(2);
		let steps = 0;
		while (nextScale(editor.peaks.scale, 1, editor.peaks.steps) !== undefined) {
			editor.resizeBar(1);
			steps++;
		}
		expect(steps).toBeGreaterThan(NAME_SCALES.length - NAME_SCALES.indexOf(1) - 1);
		expect(editor.peakPatches[peak.id]?.scale).toBe(peak.mostScale);
		await expect.element(control('Larger peak')).toBeDisabled();
		await derived(editor);
		await expect.poll(() => editor.peaks.selected?.footM).toBeCloseTo(peak.footM * peak.mostScale);
		await expect.poll(() => bar().element().textContent).toContain(timesOf(peak.mostScale));
	});

	const handle = () => page.getByRole('slider', { name: 'Peak size' });

	it('sizes a peak by the handle on its round, dragged and from the keyboard, each one undo step', async () => {
		const editor = await world();
		await onCanvas(editor);
		const peak = await selectMiddle(editor);
		await expect.element(handle()).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		const { undoStack } = editor.world.session.undo;
		const steps = undoStack.length;
		const LARGER = 1.5;
		const element = handle().element();
		const from = element.getBoundingClientRect();
		const to = editor.screenOf({ x: peak.x + peak.footM * LARGER, y: peak.y });
		const host = canvas().element().getBoundingClientRect();
		const at = (x: number, y: number, type: string) =>
			element.dispatchEvent(
				new PointerEvent(type, { pointerId: 1, button: 0, bubbles: true, clientX: x, clientY: y }),
			);
		at(from.x + from.width / 2, from.y + from.height / 2, 'pointerdown');
		at(host.left + to.x, host.top + to.y, 'pointermove');
		// While it is dragged, the round shows the size it would be.
		expect(editor.peaks.sizeDraft).toBeCloseTo(LARGER, 1);
		at(host.left + to.x, host.top + to.y, 'pointerup');
		expect(undoStack).toHaveLength(steps + 1);
		expect(editor.peakPatches[peak.id]?.scale).toBeCloseTo(LARGER, 1);
		await derived(editor);
		handle().element().focus();
		await userEvent.keyboard('{End}');
		expect(editor.peakPatches[peak.id]?.scale).toBe(peak.mostScale);
		await userEvent.keyboard('{Home}');
		expect(editor.peakPatches[peak.id]?.scale).toBe(0.5);
		await userEvent.keyboard('{ArrowRight}');
		expect(editor.peakPatches[peak.id]?.scale).toBe(NAME_SCALES[1]);
		expect(undoStack).toHaveLength(steps + 4);
	});

	it('keeps the bar on the canvas over a peak larger than the view', async () => {
		const editor = await world(PATCH_HALF_M);
		await onCanvas(editor);
		const peak = await selectMiddle(editor);
		editor.peaks.sizeTo(peak.mostScale);
		await derived(editor);
		const CLOSE = 16;
		editor.view = { centerX: peak.x, centerY: peak.y, magnification: CLOSE };
		await expect.element(bar()).toBeVisible();
		const shown = bar().element().getBoundingClientRect();
		const host = canvas().element().getBoundingClientRect();
		expect(shown.top).toBeGreaterThanOrEqual(host.top);
		expect(shown.bottom).toBeLessThanOrEqual(host.bottom);
	});
});
