import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import RoundOutPart from '../testing/round-out-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const FOREST = { layer: 'cover', value: 'forest' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const FOREST_HALF_M = 60_000;
const WEST = { x: -150_000, y: 0 };
const EAST = { x: 150_000, y: 0 };
const SHORE = { x: 0, y: 300_000 };
const VIEWPORT = { widthPx: 1_280, heightPx: 720 };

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

/**
 * A dry island with a name and a description, and a forest at each end. Both forests are named
 * Elderwood and have empty Details, so each has two issues.
 */
async function shown(): Promise<{ editor: Editor; land: string; west: string; east: string }> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.paint(FOREST, [square(WEST, FOREST_HALF_M)], CORRIDOR_M);
	editor.paint(FOREST, [square(EAST, FOREST_HALF_M)], CORRIDOR_M);
	editor.stage = 'places';
	await derived(editor);
	const land = await name(editor, SHORE, 'Kestria');
	editor.describe(land, [{ text: 'An island.' }]);
	const west = await name(editor, WEST, 'Elderwood');
	const east = await name(editor, EAST, 'Elderwood');
	editor.select(undefined);
	editor.stage = 'terrain';
	// Wide enough for the strip to stand in the map's foot row, as on a laptop.
	await page.viewport(VIEWPORT.widthPx, VIEWPORT.heightPx);
	render(EditorPart, { component: RoundOutPart, editor });
	return { editor, land, west, east };
}

const opener = () => page.getByRole('button', { name: 'Round out', exact: true });
const strip = () => page.getByRole('region', { name: 'Round out' });
const next = () => page.getByRole('button', { name: 'Next' });
const previous = () => page.getByRole('button', { name: 'Previous' });
const filter = () => page.getByRole('button', { name: /^Filter/ });
const kind = (label: string) => page.getByRole('menuitemradio', { name: new RegExp(`^${label}`) });
/** A filter row's text, with runs of whitespace as one space. */
const rowText = (label: string) => kind(label).element().textContent?.replace(/\s+/g, ' ').trim();
/** The key of the issue the strip shows. */
const shownKey = () => strip().element().querySelector('[data-issue]')?.getAttribute('data-issue');

/** Waits until the strip's text contains the given text. */
async function says(text: string): Promise<void> {
	await expect.poll(() => strip().element().textContent).toContain(text);
}

/** Whether a point of the ground is near the middle of the canvas. */
function atMiddle(editor: Editor, ground: Point): boolean {
	const NEAR_PX = 80;
	const { x, y } = editor.screenOf(ground);
	const { widthPx, heightPx } = editor.viewport;
	return Math.abs(x - widthPx / 2) < NEAR_PX && Math.abs(y - heightPx / 2) < NEAR_PX;
}

describe('Round out', () => {
	it('opens in Places with the Select tool, at the first issue, with its thing selected and centered', async () => {
		const { editor, west, east } = await shown();
		await opener().click();
		await expect.element(strip()).toBeVisible();
		expect(editor.stage).toBe('places');
		expect(editor.tool).toBe('select');
		await says('1 of 4');
		await says('Elderwood');
		await says('1 other has the same name.');
		expect([west, east]).toContain(editor.selectedId);
		expect(atMiddle(editor, editor.selectedId === west ? WEST : EAST)).toBe(true);
	});

	it('steps forward and back from the keyboard, and wraps at both ends', async () => {
		const { editor } = await shown();
		await opener().click();
		const first = editor.selectedId;
		next().element().focus();
		await userEvent.keyboard('{Enter}');
		await says('2 of 4');
		expect(editor.selectedId).not.toBe(first);
		await userEvent.keyboard('{Enter}{Enter}');
		await says('4 of 4');
		await says('Its Details are empty.');
		await userEvent.keyboard('{Enter}');
		await says('1 of 4');
		expect(editor.selectedId).toBe(first);
		previous().element().focus();
		await userEvent.keyboard('{Enter}');
		await says('4 of 4');
	});

	it('shows each kind’s count in the filter menu, and steps through the chosen kind only', async () => {
		await shown();
		await opener().click();
		await filter().click();
		await expect.poll(() => rowText('All')).toBe('All 4');
		await expect.poll(() => rowText('Duplicate names')).toBe('Duplicate names 2');
		await expect.element(kind('Names that do not fit')).not.toBeInTheDocument();
		await kind('Empty Details').click();
		await says('1 of 2');
		await says('Its Details are empty.');
		await expect.poll(() => filter().element().textContent?.trim()).toBe('Empty Details');
		await next().click();
		await next().click();
		await says('1 of 2');
	});

	it('starts a fix from its button, says Resolved once the issue is gone, and moves on with Next', async () => {
		const { editor } = await shown();
		await opener().click();
		const renamed = editor.selectedId;
		await page.getByRole('button', { name: 'Rename' }).click();
		expect(editor.naming).toEqual({ entityId: renamed });
		// The button goes while its action is under way.
		await expect.element(page.getByRole('button', { name: 'Rename' })).not.toBeInTheDocument();
		editor.commitName('Greywood');
		await derived(editor);
		// Renaming one forest resolves the duplicate issue of both.
		await says('Resolved.');
		await says('2 left');
		await expect.element(page.getByRole('button', { name: 'Rename' })).not.toBeInTheDocument();
		await next().click();
		await says('1 of 2');
		await says('Its Details are empty.');
	});

	it('opens empty Details for editing', async () => {
		const { editor } = await shown();
		await opener().click();
		await filter().click();
		await kind('Empty Details').click();
		const empty = editor.selectedId;
		await page.getByRole('button', { name: 'Edit Details' }).click();
		expect(editor.detailsId).toBe(empty);
		expect(editor.detailsEditAsked).toBe(empty);
		await expect
			.element(page.getByRole('button', { name: 'Edit Details' }))
			.not.toBeInTheDocument();
	});

	it('centers the map on the issue again when its name is pressed', async () => {
		const { editor, west } = await shown();
		await opener().click();
		const ground = editor.selectedId === west ? WEST : EAST;
		editor.view = { ...editor.view, centerX: editor.view.centerX + 300_000 };
		expect(atMiddle(editor, ground)).toBe(false);
		await page.getByRole('button', { name: 'Go to Elderwood' }).click();
		expect(atMiddle(editor, ground)).toBe(true);
	});

	it('keeps the current issue when another issue is resolved', async () => {
		const { editor } = await shown();
		await opener().click();
		await next().click();
		await says('2 of 4');
		const key = shownKey();
		editor.describe(editor.selectedId ?? '', [{ text: 'Old oaks.' }]);
		await says('2 of 3');
		expect(shownKey()).toBe(key);
	});

	it('lists a land with no name, opens its name field on going to it, and resolves once it is named', async () => {
		const { editor, land } = await shown();
		editor.removeName(land);
		await derived(editor);
		await opener().click();
		await filter().click();
		await expect.poll(() => rowText('Unnamed')).toBe('Unnamed 1');
		await kind('Unnamed').click();
		await says('1 of 1');
		await says('It has no name.');
		// Going to it opens the field its name is typed in, so the Name button is not shown.
		await expect.poll(() => editor.naming && 'candidates' in editor.naming).toBe(true);
		await expect
			.element(page.getByRole('button', { name: 'Name', exact: true }))
			.not.toBeInTheDocument();
		editor.cancelNaming();
		await page.getByRole('button', { name: 'Name', exact: true }).click();
		await expect.poll(() => editor.naming && 'candidates' in editor.naming).toBe(true);
		editor.commitName('Kestria');
		await derived(editor);
		await says('Resolved.');
		await says('0 left');
	});

	// Regression: it went to the first issue it knew of before the unnamed things were listed, which
	// stand ahead of others, and so opened at the 36th of 49.
	it('opens at the first issue however late the unnamed things are listed', async () => {
		const { editor, land, west } = await shown();
		editor.removeName(land);
		editor.removeName(west);
		await derived(editor);
		const listed = editor.unnamedThings.bind(editor);
		editor.unnamedThings = async () => {
			const things = await listed();
			await new Promise((resolve) => setTimeout(resolve, 100));
			return things;
		};
		await opener().click();
		await says('It has no name.');
		await says('1 of ');
	});

	it('closes when the stage changes, and says so when there are no issues', async () => {
		const { editor, west, east } = await shown();
		await opener().click();
		await expect.element(strip()).toBeVisible();
		editor.stage = 'terrain';
		await expect.element(strip()).not.toBeInTheDocument();
		editor.removeName(west);
		editor.describe(east, [{ text: 'Old oaks.' }]);
		await derived(editor);
		await opener().click();
		await says('No issues.');
		await expect.element(next()).toHaveAttribute('aria-disabled', 'true');
		await expect.element(previous()).toHaveAttribute('aria-disabled', 'true');
	});

	// Regression: the first issue a change made was gone to at once, which moved the map and closed
	// the name field the user was typing in.
	it('stays where the user is working when a change makes the first issue', async () => {
		const { editor, west, east } = await shown();
		editor.removeName(west);
		editor.describe(east, [{ text: 'Old oaks.' }]);
		await derived(editor);
		await opener().click();
		await says('No issues.');
		const { view } = editor;
		editor.describe(east, []);
		await derived(editor);
		await says('1 left');
		expect(editor.view).toEqual(view);
		expect(editor.selectedId).toBeUndefined();
		next().element().focus();
		await userEvent.keyboard('{Enter}');
		await says('1 of 1');
		expect(editor.selectedId).toBe(east);
	});

	it('has no accessibility violations in either color scheme, with an issue shown and with the filter menu open', async () => {
		await shown();
		opener().element().focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(strip()).toBeVisible();
		try {
			for (const dark of [false, true]) {
				document.documentElement.classList.toggle('dark', dark);
				await Promise.all(document.getAnimations().map((animation) => animation.finished));
				expect((await axe.run(document.body)).violations, dark ? 'dark' : 'light').toEqual([]);
			}
		} finally {
			document.documentElement.classList.remove('dark');
		}
		filter().element().focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(kind('All')).toBeVisible();
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		// The menu is drawn in a portal, outside the page's landmarks.
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});
});
