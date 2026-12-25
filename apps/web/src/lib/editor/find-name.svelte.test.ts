import '../../routes/layout.css';
import { DEFAULT_TYPEFACE } from '@map/text';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import { faces } from './faces';
import FindName from './find-name.svelte';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const FOREST = { layer: 'cover', value: 'forest' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const FOREST_HALF_M = 60_000;
const WEST = { x: -150_000, y: 0 };
const EAST = { x: 150_000, y: 0 };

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

async function name(editor: Editor, ground: Point, text: string): Promise<string> {
	await editor.clickAt(editor.pageOf(ground));
	editor.commitName(text);
	await derived(editor);
	return editor.selectedId ?? '';
}

/** A rainless land with a forest at either end, each named, and the button that finds a name. */
async function shown(): Promise<{ editor: Editor; elder: string; grey: string }> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.paint(FOREST, [square(WEST, FOREST_HALF_M)], CORRIDOR_M);
	editor.paint(FOREST, [square(EAST, FOREST_HALF_M)], CORRIDOR_M);
	editor.stage = 'places';
	await derived(editor);
	const elder = await name(editor, WEST, 'Elderwood');
	const grey = await name(editor, EAST, 'Greywood');
	editor.select(undefined);
	render(EditorPart, { component: FindName, editor });
	return { editor, elder, grey };
}

/** How much closer than where a world opens the view comes to put one forest out of it. */
const CLOSER = 16;

/** Whether a point of the ground is on screen. */
function inView(editor: Editor, ground: Point): boolean {
	const { x, y } = editor.screenOf(ground);
	const { widthPx, heightPx } = editor.viewport;
	return x >= 0 && x <= widthPx && y >= 0 && y <= heightPx;
}

const findButton = () => page.getByRole('button', { name: /^Find/ });
const field = () => page.getByPlaceholder('Type part of a name');
const option = (name: string) => page.getByRole('option', { name: new RegExp(`^${name}`) });

describe('finding a name', () => {
	it('lists the names that hold what is typed, each with what it names', async () => {
		await shown();
		await findButton().click();
		await expect.element(field()).toHaveFocus();
		await userEvent.type(field(), 'WOOD');
		await expect.element(option('Elderwood')).toHaveTextContent('Elderwood Forest');
		await expect.element(option('Greywood')).toBeVisible();
		await userEvent.clear(field());
		await userEvent.type(field(), 'ash');
		await expect.element(page.getByText('No names match “ash”.')).toBeVisible();
	});

	// Regression: Details ask what else a thing is known as, and Find said that nothing matched it.
	it('finds a thing by what else it is known as, and shows that name', async () => {
		const { editor, elder } = await shown();
		expect(editor.saveDetails(elder, { fields: { aka: { text: 'The Dim Halls' } } })).toBe(true);
		await findButton().click();
		await userEvent.type(field(), 'dim');
		await expect
			.element(option('Elderwood'))
			.toHaveTextContent('Elderwood Forest Also known as The Dim Halls');
		await userEvent.clear(field());
		await userEvent.type(field(), 'elder');
		await expect.element(option('Elderwood')).toHaveTextContent('Elderwood Forest');
		await option('Elderwood').click();
		expect(editor.selectedId).toBe(elder);
	});

	it('selects the name chosen and puts it in the middle of the map, from the keyboard', async () => {
		const { editor, grey } = await shown();
		// Close in on the west forest, which leaves the east one out of view.
		editor.zoomBy(CLOSER, editor.screenOf(WEST));
		expect(inView(editor, EAST)).toBe(false);
		findButton().element().focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(field()).toHaveFocus();
		await userEvent.keyboard('grey');
		await expect.element(option('Greywood')).toBeVisible();
		await userEvent.keyboard('{Enter}');
		expect(editor.selectedId).toBe(grey);
		await expect.element(field()).not.toBeInTheDocument();
		expect(inView(editor, EAST)).toBe(true);
		const label = editor.scene?.labels?.find(({ provenance }) => provenance[0] === grey);
		if (!label) throw new Error('Greywood has no name on the map');
		const { x, y } = editor.labelMiddle(label);
		expect(x).toBeCloseTo(editor.viewport.widthPx / 2, 0);
		expect(y).toBeCloseTo(editor.viewport.heightPx / 2, 0);
	});

	it('puts a name chosen in the middle of the map though it was in view already', async () => {
		const { editor, elder } = await shown();
		expect(inView(editor, WEST)).toBe(true);
		await findButton().click();
		await userEvent.type(field(), 'elder');
		await option('Elderwood').click();
		expect(editor.selectedId).toBe(elder);
		const label = editor.scene?.labels?.find(({ provenance }) => provenance[0] === elder);
		if (!label) throw new Error('Elderwood has no name on the map');
		const { x, y } = editor.labelMiddle(label);
		expect(x).toBeCloseTo(editor.viewport.widthPx / 2, 0);
		expect(y).toBeCloseTo(editor.viewport.heightPx / 2, 0);
	});

	// Regression: Find put a name in the middle of the map at whatever zoom the map was, where a
	// small name was not drawn at all.
	it('zooms in to a name too small to read, and stays there for a name that can be read', async () => {
		const { editor } = await shown();
		editor.faces = await faces(DEFAULT_TYPEFACE);
		editor.fitWorld();
		const go = async (typed: string, name: string) => {
			await findButton().click();
			await userEvent.type(field(), typed);
			await option(name).click();
		};
		const far = editor.view.magnification;
		await go('elder', 'Elderwood');
		const near = editor.view.magnification;
		expect(near).toBeGreaterThan(far);
		await go('grey', 'Greywood');
		expect(editor.view.magnification).toBe(near);
		editor.zoomIn();
		const closer = editor.view.magnification;
		await go('elder', 'Elderwood');
		expect(editor.view.magnification).toBe(closer);
	});

	it('selects the name clicked, and opens again empty', async () => {
		const { editor, elder } = await shown();
		await findButton().click();
		await userEvent.type(field(), 'elder');
		await option('Elderwood').click();
		expect(editor.selectedId).toBe(elder);
		await findButton().click();
		await expect.element(field()).toHaveValue('');
		await expect.element(option('Elderwood')).not.toBeInTheDocument();
	});

	it('goes down the names found with Tab and up them with Shift Tab, as with the arrow keys', async () => {
		await shown();
		await findButton().click();
		await userEvent.type(field(), 'wood');
		await expect.element(option('Elderwood')).toHaveAttribute('aria-selected', 'true');
		await userEvent.keyboard('{Tab}');
		await expect.element(option('Greywood')).toHaveAttribute('aria-selected', 'true');
		await expect.element(field()).toHaveFocus();
		await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
		await expect.element(option('Elderwood')).toHaveAttribute('aria-selected', 'true');
		await expect.element(field()).toHaveFocus();
	});

	it('shows the name the keyboard is on, in a tone of its own on the dialog, in either scheme', async () => {
		await shown();
		await findButton().click();
		await userEvent.type(field(), 'wood');
		await expect.element(option('Elderwood')).toHaveAttribute('aria-selected', 'true');
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		const dialog = page.getByRole('dialog').element();
		const tones = () => ({
			on: getComputedStyle(option('Elderwood').element()).backgroundColor,
			off: getComputedStyle(option('Greywood').element()).backgroundColor,
			dialog: getComputedStyle(dialog.querySelector('[data-slot=command]') ?? dialog)
				.backgroundColor,
		});
		try {
			for (const dark of [false, true]) {
				document.documentElement.classList.toggle('dark', dark);
				// Read once the colors have changed: mid-change they are the last scheme's blended in.
				await Promise.all(document.getAnimations().map((animation) => animation.finished));
				const { on, off, dialog: under } = tones();
				expect(on, dark ? 'dark' : 'light').not.toBe(under);
				expect(off).not.toBe(on);
			}
		} finally {
			document.documentElement.classList.remove('dark');
		}
	});

	it('has no accessibility violations, closed and listing names', async () => {
		await shown();
		expect((await axe.run(document.body)).violations).toEqual([]);
		// Opened from the keyboard: a pointer left on the button would hold its tooltip open.
		findButton().element().focus();
		await userEvent.keyboard('{Enter}');
		await userEvent.type(field(), 'wood');
		await expect.element(option('Greywood')).toBeVisible();
		await expect.poll(() => document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
		// Read once the dialog has faded in: mid-fade its colors are the page's blended in.
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
