// The app's own styles: the card under a name, and its picker, are CSS.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const HOLT_AT = { x: 40_000, y: -60_000 };
const WICK_AT = { x: -160_000, y: 90_000 };
const MAGNIFICATION = 4;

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

/** A land with Holt and Wick on it, on the canvas in Places with Select in hand, Holt selected. */
async function shown(): Promise<{ editor: Editor; holt: string; wick: string }> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.tool = 'point';
	await derived(editor);
	const put = async (at: Point, name: string) => {
		await editor.putPointAt(editor.pageOf(at), true);
		editor.commitName(name);
		await derived(editor);
		const id = editor.selectedId;
		if (!id) throw new Error(`${name} was not put on the map`);
		return id;
	};
	const wick = await put(WICK_AT, 'Wick');
	const holt = await put(HOLT_AT, 'Holt');
	editor.tool = 'select';
	const middle = editor.pageOf(HOLT_AT);
	editor.view = { centerX: middle.x, centerY: middle.y, magnification: MAGNIFICATION };
	render(EditorPart, { component: CanvasPart, editor });
	const host = page
		.getByRole('application', { name: 'Map canvas' })
		.element()
		.getBoundingClientRect();
	await expect.poll(() => editor.viewport.widthPx).toBe(host.width);
	await derived(editor);
	editor.select(holt);
	return { editor, holt, wick };
}

const field = () => page.getByRole('textbox', { name: 'Description of Holt' });
/** Land with nothing named on it. */
const OPEN_LAND = { x: 200_000, y: 200_000 };

/** Points at a place of the ground with the mouse, as a hand does to read what is there. */
function pointAt(editor: Editor, at: Point): void {
	const host = page.getByRole('application', { name: 'Map canvas' }).element();
	const { left, top } = host.getBoundingClientRect();
	const screen = editor.screenOf(editor.pageOf(at));
	host.dispatchEvent(
		new PointerEvent('pointermove', {
			pointerId: 1,
			bubbles: true,
			clientX: left + screen.x,
			clientY: top + screen.y,
		}),
	);
}
const descriptionOf = (editor: Editor, id: string) => editor.entity(id)?.description;

describe('a named thing’s description', () => {
	it('is written from the bar over its name, another thing mentioned by @, as one undo step', async () => {
		const { editor, holt, wick } = await shown();
		const steps = editor.world.session.undo.undoStack.length;
		await page.getByRole('button', { name: 'Description' }).click();
		await expect.element(field()).toHaveFocus();
		await userEvent.keyboard('A mill town a day from @Wi');
		await expect.element(page.getByRole('option', { name: /^Wick/ })).toBeVisible();
		await userEvent.keyboard('{Enter}');
		await expect.element(page.getByRole('option', { name: /^Wick/ })).not.toBeInTheDocument();
		await userEvent.keyboard('by the old road.{Enter}');
		expect(descriptionOf(editor, holt)).toEqual([
			{ text: 'A mill town a day from ' },
			{ mention: wick, name: 'Wick' },
			{ text: ' by the old road.' },
		]);
		expect(editor.world.session.undo.undoStack.length).toBe(steps + 1);
		// Kept, it is written no more: nothing of it stays over the map.
		await expect.element(field()).not.toBeInTheDocument();
		expect(document.querySelector('[data-slot="description"]')).toBeNull();
		editor.undo();
		expect(descriptionOf(editor, holt)).toBeUndefined();
	});

	// Regression: the field opened between the bar and the name, so the bar leapt away from
	// under the pointer that had pressed its button.
	it('is written under the name, the bar staying where it was pressed', async () => {
		await shown();
		const bar = () => document.querySelector('[data-slot="name-bar"]')?.getBoundingClientRect();
		const card = () => document.querySelector('[data-slot="description"]')?.getBoundingClientRect();
		await expect.poll(() => bar()?.width ?? 0).toBeGreaterThan(0);
		const before = bar();
		await page.getByRole('button', { name: 'Description' }).click();
		await expect.element(field()).toHaveFocus();
		await expect.poll(() => card()?.top ?? 0).toBeGreaterThanOrEqual(bar()?.bottom ?? 0);
		expect([bar()?.left, bar()?.top]).toEqual([before?.left, before?.top]);
		// Still under the pointer, the button pressed again keeps what was written and closes the field.
		await page.getByRole('button', { name: 'Description' }).click();
		await expect.element(field()).not.toBeInTheDocument();
	});

	it('says which of the names offered the arrows are on, for what reads the field out', async () => {
		const { editor } = await shown();
		editor.describeBarName();
		await expect.element(field()).toHaveFocus();
		expect(field().element().getAttribute('aria-activedescendant')).toBeNull();
		await userEvent.keyboard('Near @');
		const option = page.getByRole('option', { name: /^Wick/ });
		await expect.element(option).toBeVisible();
		await expect
			.poll(() => field().element().getAttribute('aria-activedescendant'))
			.toBe(option.element().id);
		const list = option.element().closest('[role="listbox"]');
		expect(field().element().getAttribute('aria-controls')).toBe(list?.id);
		// With no name to offer there is no list to point at.
		await userEvent.keyboard('zzz');
		await expect.element(option).not.toBeInTheDocument();
		expect(field().element().getAttribute('aria-controls')).toBeNull();
		expect(field().element().getAttribute('aria-activedescendant')).toBeNull();
	});

	it('offers the names that hold what follows the @, moved through with the arrow keys', async () => {
		const { editor, holt, wick } = await shown();
		editor.describeBarName();
		await expect.element(field()).toHaveFocus();
		// An @ alone offers every name but its own thing's.
		await userEvent.keyboard('Near @');
		await expect.element(page.getByRole('option', { name: /^Wick/ })).toBeVisible();
		expect(page.getByRole('option', { name: /^Holt/ }).elements()).toEqual([]);
		await userEvent.keyboard('{ArrowDown}{ArrowUp}{Tab}{Enter}');
		expect(descriptionOf(editor, holt)).toEqual([
			{ text: 'Near ' },
			{ mention: wick, name: 'Wick' },
		]);
	});

	it('is left as it was on Escape, and kept on leaving it for anything else', async () => {
		const { editor, holt } = await shown();
		editor.describeBarName();
		await expect.element(field()).toHaveFocus();
		await userEvent.keyboard('A draft');
		await userEvent.keyboard('{Escape}');
		expect(descriptionOf(editor, holt)).toBeUndefined();
		// Escape left the field, not the name: Holt is still selected.
		expect(editor.selectedId).toBe(holt);
		editor.describeBarName();
		await expect.element(field()).toHaveFocus();
		await userEvent.keyboard('Kept');
		await userEvent.keyboard('{Tab}');
		expect(descriptionOf(editor, holt)).toEqual([{ text: 'Kept' }]);
	});

	it('reads out under its name in the cue beside the pointer, a mention by the name its thing bears, a thing gone by the one it had', async () => {
		const { editor, holt, wick } = await shown();
		editor.describe(holt, [{ text: 'Upriver from ' }, { mention: wick, name: 'Wick' }]);
		editor.stage = 'view';
		const cueOf = () => document.querySelector('[data-slot="point-cue-description"]');
		const point = () => pointAt(editor, HOLT_AT);
		point();
		await expect.poll(() => cueOf()?.textContent).toBe('Upriver from Wick');
		expect(document.querySelector('[data-slot="point-cue"]')?.textContent).toContain('Holt');
		// Regression: a mention that cannot be followed from the cue was drawn in the color of a link.
		const mention = [...(cueOf()?.querySelectorAll('span') ?? [])].find(
			(span) => span.textContent === 'Wick',
		);
		expect(mention && getComputedStyle(mention).color).toBe(
			getComputedStyle(cueOf() as Element).color,
		);
		editor.stage = 'places';
		editor.rename(wick);
		editor.commitName('Wickham');
		editor.stage = 'view';
		point();
		await expect.poll(() => cueOf()?.textContent).toBe('Upriver from Wickham');
		editor.stage = 'places';
		editor.removeName(wick);
		editor.stage = 'view';
		point();
		await expect
			.poll(() => cueOf()?.querySelector('.text-fg-muted')?.firstChild?.textContent)
			.toBe('Wickham');
		// A thing with no description is named alone.
		pointAt(editor, OPEN_LAND);
		await expect.poll(() => cueOf()).toBeNull();
	});

	it('is written no more once another thing is selected', async () => {
		const { editor, wick } = await shown();
		editor.describeBarName();
		await expect.element(field()).toHaveFocus();
		await userEvent.keyboard('Half a thought');
		editor.select(wick);
		await expect.element(field()).not.toBeInTheDocument();
		expect(editor.describing).toBeUndefined();
	});

	it('has no accessibility violations, written or read', async () => {
		const { editor, holt, wick } = await shown();
		// The picker is portaled to the body, outside the test's landmarks, as it is outside the page's in the app.
		const options = { rules: { region: { enabled: false } } };
		editor.describeBarName();
		await expect.element(field()).toHaveFocus();
		await userEvent.keyboard('By @');
		await expect.element(page.getByRole('option', { name: /^Wick/ })).toBeVisible();
		expect((await axe.run(document.body, options)).violations).toEqual([]);
		await userEvent.keyboard('{Escape}{Escape}');
		editor.describe(holt, [{ mention: wick, name: 'Wick' }]);
		editor.stage = 'view';
		pointAt(editor, HOLT_AT);
		await expect
			.poll(() => document.querySelector('[data-slot="point-cue-description"]'))
			.not.toBeNull();
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});
});
