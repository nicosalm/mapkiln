import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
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
const EDGE_WANDERS_PX = 12;
const FLIGHT_MS = 300;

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

	it('selects the name chosen and takes the map to all of what it names, from the keyboard', async () => {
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
		// Its own edge wanders a little from the square that was painted.
		const { x, y } = editor.screenOf(EAST);
		expect(Math.abs(x - editor.viewport.widthPx / 2)).toBeLessThan(EDGE_WANDERS_PX);
		expect(Math.abs(y - editor.viewport.heightPx / 2)).toBeLessThan(EDGE_WANDERS_PX);
		expect(inView(editor, { x: EAST.x - FOREST_HALF_M, y: EAST.y - FOREST_HALF_M })).toBe(true);
		expect(inView(editor, { x: EAST.x + FOREST_HALF_M, y: EAST.y + FOREST_HALF_M })).toBe(true);
	});

	it('shows a thing in the same view wherever the map was', async () => {
		const { editor, elder, grey } = await shown();
		editor.fitWorld();
		editor.lookUp(elder);
		const first = editor.view;
		editor.lookUp(grey);
		editor.zoomBy(CLOSER, editor.screenOf(EAST));
		editor.lookUp(elder);
		expect(editor.view).toEqual(first);
	});

	// Regression: the map jumped, so that no one could tell where it had gone.
	it('flies there, and stops where it is once someone moves the map', async () => {
		const { editor, elder, grey } = await shown();
		editor.longestFlightMs = () => FLIGHT_MS;
		editor.zoomBy(CLOSER, editor.screenOf(WEST));
		const from = editor.view;
		editor.lookUp(grey);
		expect(editor.view).toEqual(from);
		expect(editor.flying).toBe(true);
		await expect.poll(() => editor.flying).toBe(false);
		const there = editor.view;
		editor.lookUp(elder);
		await expect.poll(() => editor.view.centerX).not.toBe(there.centerX);
		editor.mapPressed();
		const stopped = editor.view;
		await new Promise((resolve) => setTimeout(resolve, FLIGHT_MS));
		expect(editor.view).toBe(stopped);
		expect(editor.flying).toBe(false);
	});

	// Regression: the list kept what was chosen last lit, so a name pasted the next time could not be chosen.
	it('goes to a pasted name on Enter, the second time as well', async () => {
		const { editor, elder, grey } = await shown();
		for (const [name, id] of [
			['Elderwood', elder],
			['Greywood', grey],
		] as const) {
			await findButton().click();
			await expect.element(field()).toHaveFocus();
			await field().fill(name);
			await expect.element(option(name)).toHaveAttribute('aria-selected', 'true');
			await userEvent.keyboard('{Enter}');
			expect(editor.selectedId).toBe(id);
			await expect.element(field()).not.toBeInTheDocument();
		}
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
