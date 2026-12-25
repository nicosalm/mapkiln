import { placePiece, placePoint, writeDetails } from '@map/doc';
import axe from 'axe-core';
import { tick } from 'svelte';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { RoomConnection } from '../sync/room-connection.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { heldEngine, immediateEngine, testWorld } from '../testing/test-world';
import { villagesEditor } from '../testing/villages';
import { Editor } from './editor.svelte';
import OutlinePanel from './outline-panel.svelte';
import { roundOutOf } from './round-out.svelte';
import { toolById } from './tools';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const FOREST = { layer: 'cover', value: 'forest' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const FOREST_HALF_M = 60_000;
const SHORT_NAME = 'Esk';
const WEST = { x: -150_000, y: 0 };
const EAST = { x: 150_000, y: 0 };
const BARE = { x: 0, y: 250_000 };
const OPEN_SEA = { x: 2_500_000, y: 0 };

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

/** Paints an area over a square of ground and names it; gives the id it is named by. */
async function area(editor: Editor, ground: Point, text: string, half = 50_000): Promise<string> {
	editor.select(undefined);
	editor.stroke(toolById('zone'), [square(ground, half)], CORRIDOR_M);
	editor.commitName(text);
	await derived(editor);
	return editor.selectedId ?? '';
}

/** A rainless land with a forest at either end, in the stage where things are named. */
async function shown(): Promise<Editor> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.paint(FOREST, [square(WEST, FOREST_HALF_M)], CORRIDOR_M);
	editor.paint(FOREST, [square(EAST, FOREST_HALF_M)], CORRIDOR_M);
	editor.stage = 'places';
	await derived(editor);
	render(EditorPart, { component: OutlinePanel, editor });
	return editor;
}

const panel = () => page.getByRole('region', { name: 'Outline' });
/** The view's center over a point of ground. */
const centerOver = (editor: Editor, ground: Point) => {
	const at = editor.pageOf(ground);
	return { centerX: at.x, centerY: at.y };
};
const group = (name: string) => page.getByRole('region', { name, exact: true });
const row = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}\\b`) });
const button = (name: string) => page.getByRole('button', { name, exact: true });

describe('outline panel', () => {
	it('says how to name something while nothing is named', async () => {
		await shown();
		await expect.element(panel()).toBeVisible();
		await expect.element(page.getByText(/There are no names yet/)).toBeVisible();
		expect(page.getByRole('listitem').elements()).toHaveLength(0);
	});

	it('leaves out what a resize put past the world’s edges, and lists it again once undone', async () => {
		const editor = await shown();
		await area(editor, EAST, 'Eastmark');
		await expect.element(row('Eastmark')).toBeVisible();
		const { minX, minY, maxY } = editor.bounds;
		editor.edges.drag({ x: 1, y: 0 }, { x: 0, y: 0 }, false);
		editor.edges.release();
		editor.edges.confirm();
		expect(editor.bounds.maxX).toBe(0);
		expect(editor.bounds).toMatchObject({ minX, minY, maxY });
		await expect.element(row('Eastmark')).not.toBeInTheDocument();
		editor.undo();
		await expect.element(row('Eastmark')).toBeVisible();
	});

	it('is not there once it is closed', async () => {
		const editor = await shown();
		await button('Close outline').click();
		expect(editor.outlineOpen).toBe(false);
		await expect.element(panel()).not.toBeInTheDocument();
	});

	it('lists what is named by kind, each by name with what it is', async () => {
		const editor = await shown();
		await name(editor, WEST, 'Greywood');
		await name(editor, EAST, 'Ashenwood');
		await name(editor, BARE, 'Aldmark');
		await name(editor, OPEN_SEA, 'The Sundering Sea');
		await expect.element(page.getByText(/There are no names yet/)).not.toBeInTheDocument();
		const headings = page
			.getByRole('heading', { level: 3 })
			.elements()
			.map((heading) => heading.textContent?.trim());
		expect(headings).toEqual(['Land', 'Water', 'Cover']);
		const rows = (name: string) =>
			Array.from(group(name).element().querySelectorAll('li')).map((item) =>
				item
					.querySelector('button[aria-keyshortcuts], button:not([aria-label])')
					?.textContent?.replace(/\s+/g, ' ')
					.trim(),
			);
		// Within a kind, by name.
		expect(rows('Cover')).toEqual(['Ashenwood Forest', 'Greywood Forest']);
		// What it is goes unsaid where its heading says it: land under Land.
		expect(rows('Land')).toEqual(['Aldmark']);
		expect(rows('Water')).toEqual(['The Sundering Sea Sea']);
	});

	it('selects a name from its row and marks the row, and brings the name into view', async () => {
		const editor = await shown();
		const id = await name(editor, WEST, 'Greywood');
		editor.select(undefined);
		editor.view = { ...editor.view, centerX: 3_000_000, magnification: 8 };
		await row('Greywood').click();
		expect(editor.selectedId).toBe(id);
		expect(editor.view.centerX).toBeCloseTo(WEST.x, -3);
		await expect.element(row('Greywood')).toHaveAttribute('aria-current', 'true');
	});

	it('renames and removes a name from the keyboard, on its row', async () => {
		const editor = await shown();
		const id = await name(editor, WEST, 'Greywood');
		(row('Greywood').element() as HTMLElement).focus();
		await userEvent.keyboard('{F2}');
		expect(editor.naming).toEqual({ entityId: id });
		editor.commitName('Mirkwood');
		await expect.element(row('Mirkwood')).toBeVisible();
		(row('Mirkwood').element() as HTMLElement).focus();
		await userEvent.keyboard('{Delete}');
		expect(editor.entities).toEqual([]);
		await expect.element(page.getByText(/There are no names yet/)).toBeVisible();
	});

	it('renames and removes a name by its row’s buttons, which the keyboard reaches after it', async () => {
		const editor = await shown();
		const id = await name(editor, WEST, 'Greywood');
		(row('Greywood').element() as HTMLElement).focus();
		await userEvent.keyboard('{Tab}');
		await expect.element(button('Rename Greywood')).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		expect(editor.naming).toEqual({ entityId: id });
		editor.cancelNaming();
		await button('Remove the name Greywood').click();
		expect(editor.entities).toEqual([]);
		editor.undo();
		expect(editor.entity(id)?.name).toBe('Greywood');
	});

	it('lists areas under a heading of their own, after what the land holds, to select, rename and remove', async () => {
		const editor = await shown();
		await name(editor, WEST, 'Greywood');
		const field = await area(editor, BARE, 'Hyrule Field');
		await area(editor, EAST, 'Ashen March');
		const headings = page
			.getByRole('heading', { level: 3 })
			.elements()
			.map((heading) => heading.textContent?.trim());
		expect(headings).toEqual(['Cover', 'Areas']);
		// What each row says in words: its name and what it is, beside any mark and any word for a screen reader alone.
		const rows = Array.from(group('Areas').element().querySelectorAll('li')).map((item) =>
			Array.from(item.querySelectorAll('button span:not(.sr-only):not(:has(span))'))
				.map((span) => span.textContent?.trim())
				.filter((text) => text)
				.join(' '),
		);
		// What it is goes unsaid where its heading says it: an area under Areas.
		expect(rows).toEqual(['Ashen March', 'Hyrule Field']);
		await row('Hyrule Field').click();
		expect(editor.selectedId).toBe(field);
		await button('Rename Hyrule Field').click();
		expect(editor.naming).toEqual({ entityId: field });
		editor.cancelNaming();
		await button('Remove the area Hyrule Field').click();
		await expect.element(row('Hyrule Field')).not.toBeInTheDocument();
		expect(editor.zones.map(({ id }) => id)).not.toContain(field);
	});

	it('offers to paint an area’s ground again when none of it is left, where a seed’s name is placed', async () => {
		const editor = await shown();
		const field = await area(editor, BARE, 'Hyrule Field');
		editor.tool = 'zone';
		editor.zoneMode = 'clear';
		editor.stroke(toolById('zone'), [square(BARE, 200_000)], CORRIDOR_M);
		await derived(editor);
		await expect.element(group('Unplaced')).toBeVisible();
		await expect.element(page.getByText('The area is no longer on the map.')).toBeVisible();
		await expect.element(button('Place Hyrule Field')).not.toBeInTheDocument();
		editor.select(undefined);
		editor.tool = 'select';
		await button('Paint ground for Hyrule Field').click();
		expect([editor.tool, editor.selectedId, editor.zoneMode]).toEqual(['zone', field, 'add']);
		editor.stroke(toolById('zone'), [square(BARE, 50_000)], CORRIDOR_M);
		await derived(editor);
		await expect.element(group('Unplaced')).not.toBeInTheDocument();
		await expect.element(row('Hyrule Field')).toBeVisible();
		// The rest of what a name is given by its row is there for it too.
		await expect.element(button('Rename Hyrule Field')).toBeInTheDocument();
	});

	it('has no accessibility violations with areas listed, and with one that has no ground left', async () => {
		const editor = await shown();
		await area(editor, BARE, 'Hyrule Field');
		await area(editor, EAST, 'Ashen March');
		await expect.element(row('Ashen March')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		editor.tool = 'zone';
		editor.zoneMode = 'clear';
		editor.stroke(toolById('zone'), [square(EAST, 200_000)], CORRIDOR_M);
		await derived(editor);
		await expect.element(button('Paint ground for Ashen March')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('lists a name with nothing to hold on to first, and places it where the next click finds its kind', async () => {
		const editor = await shown();
		const id = await name(editor, WEST, 'Greywood');
		editor.paint({ layer: 'cover', value: null }, [square(WEST, FOREST_HALF_M * 2)], CORRIDOR_M);
		await derived(editor);
		await expect.element(group('Unplaced')).toBeVisible();
		await expect.element(page.getByText('The cover is no longer on the map.')).toBeVisible();
		expect(page.getByRole('heading', { level: 3 }).elements()[0]?.textContent?.trim()).toBe(
			'Unplaced',
		);
		const place = button('Place Greywood');
		await place.click();
		expect(editor.placingId).toBe(id);
		await expect.element(place).toHaveAttribute('aria-pressed', 'true');
		await editor.clickAt(editor.pageOf(EAST));
		await derived(editor);
		await expect.element(group('Unplaced')).not.toBeInTheDocument();
		await expect.element(row('Greywood')).toBeVisible();
		expect(editor.entity(id)).toMatchObject(EAST);
	});

	it('gives up placing a name when its button is pressed again', async () => {
		const editor = await shown();
		await name(editor, WEST, 'Greywood');
		editor.paint({ layer: 'cover', value: null }, [square(WEST, FOREST_HALF_M * 2)], CORRIDOR_M);
		await derived(editor);
		await button('Place Greywood').click();
		await button('Place Greywood').click();
		expect(editor.placingId).toBeUndefined();
	});

	it('has no accessibility violations, empty, listing names, and with one unplaced', async () => {
		const editor = await shown();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await name(editor, WEST, 'Greywood');
		await name(editor, BARE, 'Aldmark');
		await expect.element(row('Greywood')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		editor.paint({ layer: 'cover', value: null }, [square(WEST, FOREST_HALF_M * 2)], CORRIDOR_M);
		await derived(editor);
		await expect.element(group('Unplaced')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});

/** A mark after a row's name, by its icon (`eye-off`): none where it has none. */
const markOf = (name: string, icon: string, within = panel()) =>
	(
		within.getByRole('button', { name: new RegExp(`^${name}\\b`) }).elements()[0] as
			| Element
			| undefined
	)?.querySelector(`.lucide-${icon}`) ?? null;

/** The arrow at a named row's end that opens its Details. */
const detailsArrow = (name: string) =>
	page.getByRole('button', { name: `Details of ${name}`, exact: true });
/** The + in its place on a row whose Details hold nothing yet. */
const createDetails = (name: string) =>
	page.getByRole('button', { name: `Create Details page for ${name}`, exact: true });

/** Names a thing and writes a line of its Details, so that its row shows the arrow to them. */
async function described(editor: Editor, ground: Point, text: string): Promise<string> {
	const id = await name(editor, ground, text);
	editor.saveDetails(id, { fields: {}, description: [{ text: `What ${text} is.` }] });
	return id;
}

describe('outline panel, Details', () => {
	it('opens a name’s Details from the arrow at its row’s left, selecting it, and closes them from it again', async () => {
		const editor = await shown();
		const greywood = await described(editor, WEST, 'Greywood');
		await name(editor, EAST, 'Ashenwood');
		editor.select(undefined);
		await expect.element(detailsArrow('Greywood')).toHaveAttribute('aria-pressed', 'false');
		await detailsArrow('Greywood').click();
		expect(editor.detailsId).toBe(greywood);
		expect(editor.selectedId).toBe(greywood);
		await expect.element(detailsArrow('Greywood')).toHaveAttribute('aria-pressed', 'true');
		await detailsArrow('Greywood').click();
		expect(editor.detailsId).toBeUndefined();
	});

	it('swaps the Details open for the row selected', async () => {
		const editor = await shown();
		await described(editor, WEST, 'Greywood');
		const ashenwood = await name(editor, EAST, 'Ashenwood');
		await detailsArrow('Greywood').click();
		await row('Ashenwood').click();
		expect(editor.detailsId).toBe(ashenwood);
	});

	it('reaches the arrow from the keyboard', async () => {
		const editor = await shown();
		const greywood = await described(editor, WEST, 'Greywood');
		editor.select(undefined);
		(detailsArrow('Greywood').element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		expect(editor.detailsId).toBe(greywood);
	});

	it('shows the arrow on every row whose Details hold something, and a + only with the row’s actions on the rest', async () => {
		const editor = await shown();
		await described(editor, WEST, 'Greywood');
		await name(editor, EAST, 'Ashenwood');
		editor.select(undefined);
		await expect.element(detailsArrow('Greywood')).not.toHaveClass('opacity-0');
		await expect.element(detailsArrow('Ashenwood')).not.toBeInTheDocument();
		await expect.element(createDetails('Ashenwood')).toHaveClass('opacity-0');
		await expect.element(createDetails('Greywood')).not.toBeInTheDocument();
	});

	it('opens empty Details to be written in from the +, and they keep the arrow while open', async () => {
		const editor = await shown();
		const ashenwood = await name(editor, EAST, 'Ashenwood');
		editor.select(undefined);
		await createDetails('Ashenwood').click();
		expect(editor.detailsId).toBe(ashenwood);
		const details = page.getByRole('region', { name: 'Details of Ashenwood' });
		await expect.element(details.getByRole('button', { name: 'Save' })).toBeVisible();
		await expect.element(detailsArrow('Ashenwood')).toHaveAttribute('aria-pressed', 'true');
		await detailsArrow('Ashenwood').click();
		expect(editor.detailsId).toBeUndefined();
		await expect.element(createDetails('Ashenwood')).toBeInTheDocument();
	});

	it('opens Details already shown for reading in editing from the +, keeping what was typed', async () => {
		const editor = await shown();
		const ashenwood = await name(editor, EAST, 'Ashenwood');
		editor.openDetails(ashenwood);
		const details = page.getByRole('region', { name: 'Details of Ashenwood' });
		await expect.element(details.getByRole('button', { name: 'Edit' })).toBeVisible();
		editor.openDetails(ashenwood, { edit: true });
		await expect.element(details.getByRole('button', { name: 'Save' })).toBeVisible();
		await details.getByLabelText('Also known as').fill('The Old Wood');
		editor.openDetails(ashenwood, { edit: true });
		await expect.element(details.getByLabelText('Also known as')).toHaveValue('The Old Wood');
	});

	it('marks a hidden name with an eye, said in its row’s name and when pointed at', async () => {
		const editor = await shown();
		const greywood = await name(editor, WEST, 'Greywood');
		editor.hideName(greywood, true);
		await expect.poll(() => markOf('Greywood', 'eye-off')).toBeTruthy();
		await expect.element(row('Greywood')).toHaveAccessibleName(/Name hidden on the map/);
		await userEvent.hover(markOf('Greywood', 'eye-off') as Element);
		await expect
			.poll(() => document.querySelector('[data-slot="tooltip-content"]')?.textContent?.trim())
			.toBe('Name hidden on the map');
	});

	it('shows no mark to someone who may only view the world', async () => {
		const editor = await shown();
		const greywood = await name(editor, WEST, 'Greywood');
		editor.hideName(greywood, true);
		await expect.poll(() => markOf('Greywood', 'eye-off')).toBeTruthy();
		editor.stage = 'view';
		await expect.poll(() => markOf('Greywood', 'eye-off')).toBeNull();
	});
});

/** The names of the outline's rows, top to bottom, Unplaced aside. */
const rowNames = (editor: Editor) =>
	Array.from(panel().element().querySelectorAll<HTMLElement>('li[data-row]'))
		.filter((item) => !item.closest('[aria-labelledby="outline-unplaced"]'))
		.map((item) => editor.entity(item.dataset.row ?? '')?.name);

/** Which of two names the outline lists first. */
const firstOf = (editor: Editor, a: string, b: string) => {
	const names = rowNames(editor);
	return names.indexOf(a) < names.indexOf(b) ? a : b;
};

/** Takes the pointer and the keyboard's focus out of the outline, as going back to the map does. */
async function leaveOutline(): Promise<void> {
	await userEvent.unhover(panel());
	(document.activeElement as HTMLElement | null)?.blur();
}

async function sortBy(choice: string): Promise<void> {
	await button('Sort').click();
	await page.getByRole('menuitemradio', { name: choice, exact: true }).click();
	await userEvent.keyboard('{Escape}');
	await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
}

describe('outline panel, Round out', () => {
	const button = () => panel().getByRole('button', { name: 'Round out' });

	it('opens and closes Round out from its header, and shows the button as pressed while it is open', async () => {
		const editor = await shown();
		await name(editor, WEST, 'Elderwood');
		const roundOut = roundOutOf(editor);
		await expect.element(button()).toHaveAttribute('aria-pressed', 'false');
		button().element().focus();
		await userEvent.keyboard('{Enter}');
		expect(roundOut.open).toBe(true);
		await expect.element(button()).toHaveAttribute('aria-pressed', 'true');
		await roundOut.refresh();
		// The land has no name: it stands ahead of what has one and lacks Details.
		expect(roundOut.current?.title).toBe('Land');
		await userEvent.keyboard('{Enter}');
		expect(roundOut.open).toBe(false);
	});

	it('has no Round out button in the View stage', async () => {
		const editor = await shown();
		editor.stage = 'view';
		await expect.element(panel()).toBeVisible();
		await expect.element(button()).not.toBeInTheDocument();
	});
});

describe('outline panel, sorted', () => {
	const KEPT_ORDER = 'mapkiln:outline-order';
	const forget = () => localStorage.removeItem(KEPT_ORDER);
	/** Longer than the outline waits for the view to rest before it orders again. */
	const REST_MS = 400;

	it('lists every name in one list by name, saying what each is, and keeps the choice', async () => {
		forget();
		onTestFinished(forget);
		const editor = await shown();
		await name(editor, WEST, 'Greywood');
		await area(editor, BARE, 'Ashen March');
		editor.select(undefined);
		await expect.element(group('Cover')).toBeVisible();
		await sortBy('Name');
		await expect.element(group('Cover')).not.toBeInTheDocument();
		await expect.element(row('Ashen March')).toBeVisible();
		expect(
			rowNames(editor).filter((text) => text === 'Ashen March' || text === 'Greywood'),
		).toEqual(['Ashen March', 'Greywood']);
		expect(row('Greywood').element().textContent).toContain('Forest');
		expect(localStorage.getItem(KEPT_ORDER)).toBe('"name"');
	});

	it('lists nearest the middle of the view first, and again as the view moves', async () => {
		forget();
		onTestFinished(forget);
		const editor = await shown();
		await name(editor, WEST, 'Greywood');
		await name(editor, EAST, 'Ashenwood');
		editor.select(undefined);
		await sortBy('Distance from center');
		await leaveOutline();
		editor.view = { ...editor.view, ...centerOver(editor, EAST) };
		await expect.poll(() => firstOf(editor, 'Ashenwood', 'Greywood')).toBe('Ashenwood');
		editor.view = { ...editor.view, ...centerOver(editor, WEST) };
		await expect.poll(() => firstOf(editor, 'Greywood', 'Ashenwood')).toBe('Greywood');
	});

	it('keeps its order while the view moves and while the pointer is on the outline, and orders anew after', async () => {
		forget();
		onTestFinished(forget);
		const editor = await shown();
		await name(editor, WEST, 'Greywood');
		await name(editor, EAST, 'Ashenwood');
		editor.select(undefined);
		editor.view = { ...editor.view, ...centerOver(editor, WEST) };
		await sortBy('Distance from center');
		await expect.poll(() => firstOf(editor, 'Greywood', 'Ashenwood')).toBe('Greywood');
		await row('Greywood').hover();
		editor.view = { ...editor.view, ...centerOver(editor, EAST) };
		await new Promise((resolve) => setTimeout(resolve, REST_MS));
		expect(firstOf(editor, 'Greywood', 'Ashenwood')).toBe('Greywood');
		await leaveOutline();
		await expect.poll(() => firstOf(editor, 'Greywood', 'Ashenwood')).toBe('Ashenwood');
	});

	it('orders anew at once from a row double-clicked, which then heads the list', async () => {
		forget();
		onTestFinished(forget);
		const editor = await shown();
		await name(editor, WEST, 'Greywood');
		await name(editor, EAST, 'Ashenwood');
		editor.select(undefined);
		editor.view = { ...editor.view, ...centerOver(editor, WEST) };
		await sortBy('Distance from center');
		await expect.poll(() => firstOf(editor, 'Greywood', 'Ashenwood')).toBe('Greywood');
		await row('Ashenwood').dblClick();
		expect(firstOf(editor, 'Greywood', 'Ashenwood')).toBe('Ashenwood');
	});

	// Regression: shut under the pointer, the outline never heard it leave, and its list stood still for good.
	it('orders anew once the pointer has gone from an outline shut under it', async () => {
		forget();
		onTestFinished(forget);
		const editor = await shown();
		await name(editor, WEST, 'Greywood');
		await name(editor, EAST, 'Ashenwood');
		editor.select(undefined);
		editor.view = { ...editor.view, ...centerOver(editor, WEST) };
		await sortBy('Distance from center');
		await button('Close outline').click();
		// Off to the map, as the outline is shut: it hears of no leaving.
		await userEvent.hover(document.body, { position: { x: 1, y: 1 } });
		editor.view = { ...editor.view, ...centerOver(editor, EAST) };
		editor.outlineOpen = true;
		await expect.poll(() => firstOf(editor, 'Greywood', 'Ashenwood')).toBe('Ashenwood');
	});

	it('is worked from the keyboard', async () => {
		forget();
		onTestFinished(forget);
		const editor = await shown();
		await name(editor, WEST, 'Greywood');
		(button('Sort').element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await expect
			.element(page.getByRole('menuitemradio', { name: 'Category' }))
			.toHaveAttribute('aria-checked', 'true');
		await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
		await expect.element(group('Cover')).not.toBeInTheDocument();
		expect(localStorage.getItem(KEPT_ORDER)).toBe('"distance"');
	});
});

describe('outline panel, finding a row’s thing on the map', () => {
	it('puts it in the middle of the canvas on a double click, as finding a name does, where a click moves nothing it need not', async () => {
		const editor = await shown();
		const id = await name(editor, WEST, 'Greywood');
		editor.select(undefined);
		// In view, off the middle: a click selects it and leaves the map where it is.
		const view = editor.view;
		await row('Greywood').click();
		expect(editor.selectedId).toBe(id);
		expect(editor.view).toBe(view);
		await row('Greywood').dblClick();
		expect(Math.abs(editor.view.centerX - WEST.x)).toBeLessThan(FOREST_HALF_M);
		expect(Math.abs(editor.view.centerY - WEST.y)).toBeLessThan(FOREST_HALF_M);
	});

	it('brings the row of what is selected on the map into view', async () => {
		const editor = await shown();
		const id = await name(editor, WEST, 'Greywood');
		editor.select(undefined);
		await expect.element(row('Greywood')).not.toHaveAttribute('aria-current');
		const seen: Element[] = [];
		const scrolled = Element.prototype.scrollIntoView;
		Element.prototype.scrollIntoView = function (this: Element) {
			seen.push(this);
		};
		try {
			editor.select(id);
			await expect.poll(() => seen).toContain(document.querySelector(`[data-row="${id}"]`));
		} finally {
			Element.prototype.scrollIntoView = scrolled;
		}
	});
});

describe('outline panel, where the world is only viewed', () => {
	it('says where names are given while nothing is named', async () => {
		const editor = await shown();
		editor.stage = 'view';
		await expect
			.element(page.getByText(/There are no names yet\. Open Places to add one\./))
			.toBeVisible();
	});

	// Regression: someone who may only view a world was told where names are given, in a stage
	// they do not have.
	it('says only that nothing is named to someone who may never edit the world', async () => {
		const room = {
			state: { connection: 'online', role: 'viewer', synced: true, unsaved: false },
			others: new Map(),
		} as unknown as RoomConnection;
		const editor = new Editor({ ...testWorld(), room }, immediateEngine);
		editor.stage = 'view';
		render(EditorPart, { component: OutlinePanel, editor });
		await expect.element(page.getByText('There are no names yet.', { exact: true })).toBeVisible();
	});

	it('lists the same names, to select and bring into view, with nothing to change them by', async () => {
		const editor = await shown();
		const id = await name(editor, WEST, 'Greywood');
		editor.select(undefined);
		editor.stage = 'view';
		await expect.element(row('Greywood')).toBeVisible();
		await expect.element(button('Rename Greywood')).not.toBeInTheDocument();
		await expect.element(button('Remove the name Greywood')).not.toBeInTheDocument();
		await expect.element(row('Greywood')).not.toHaveAttribute('aria-keyshortcuts');
		await expect.element(createDetails('Greywood')).not.toBeInTheDocument();
		editor.view = { ...editor.view, centerX: 3_000_000, magnification: 8 };
		await row('Greywood').click();
		expect(editor.selectedId).toBe(id);
		expect(editor.view.centerX).toBeCloseTo(WEST.x, -3);
		await expect.element(row('Greywood')).toHaveAttribute('aria-current', 'true');
		// The keys that change a name do nothing on its row.
		(row('Greywood').element() as HTMLElement).focus();
		await userEvent.keyboard('{F2}{Delete}');
		expect(editor.naming).toBeUndefined();
		expect(editor.entity(id)?.name).toBe('Greywood');
		// In the stage where things are named, the row has its buttons and its keys again.
		editor.stage = 'places';
		await expect.element(button('Rename Greywood')).toBeInTheDocument();
		await expect.element(row('Greywood')).toHaveAttribute('aria-keyshortcuts', 'F2 Delete');
		await expect.element(createDetails('Greywood')).toBeInTheDocument();
	});

	it('lists a name with nothing to hold on to, without offering to place or remove it', async () => {
		const editor = await shown();
		const id = await name(editor, WEST, 'Greywood');
		editor.paint({ layer: 'cover', value: null }, [square(WEST, FOREST_HALF_M * 2)], CORRIDOR_M);
		await derived(editor);
		editor.stage = 'view';
		await expect.element(group('Unplaced')).toBeVisible();
		await expect.element(page.getByText('The cover is no longer on the map.')).toBeVisible();
		await expect
			.element(page.getByText(/These names have nothing on the map to stand on\./))
			.toBeVisible();
		await expect.element(page.getByText(/Click Place or Paint/)).not.toBeInTheDocument();
		await expect.element(button('Place Greywood')).not.toBeInTheDocument();
		await expect.element(button('Remove the name Greywood')).not.toBeInTheDocument();
		expect(editor.entity(id)?.name).toBe('Greywood');
	});

	it('has no accessibility violations, empty, listing names, and with one unplaced', async () => {
		const editor = await shown();
		editor.stage = 'view';
		await expect.element(page.getByText(/There are no names yet/)).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		editor.stage = 'places';
		await name(editor, WEST, 'Greywood');
		await name(editor, BARE, 'Aldmark');
		editor.stage = 'view';
		await expect.element(row('Greywood')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		editor.stage = 'places';
		editor.paint({ layer: 'cover', value: null }, [square(WEST, FOREST_HALF_M * 2)], CORRIDOR_M);
		await derived(editor);
		editor.stage = 'view';
		await expect.element(group('Unplaced')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});

// Last in the file: the app's stylesheet, once loaded, stays for every test after.
describe('outline panel, as the app styles it', () => {
	it('keeps a selected row, its Details arrow and a row’s + readable, in both themes', async () => {
		await import('../../routes/layout.css');
		const editor = await shown();
		const greywood = await described(editor, WEST, 'Greywood');
		await name(editor, EAST, 'Ashenwood');
		editor.select(greywood);
		await expect.element(detailsArrow('Greywood')).toBeVisible();
		(createDetails('Ashenwood').element() as HTMLElement).focus();
		await expect.element(createDetails('Ashenwood')).toBeVisible();
		try {
			for (const dark of [false, true]) {
				document.documentElement.classList.toggle('dark', dark);
				await Promise.all(document.getAnimations().map((animation) => animation.finished));
				// A tooltip opens outside the page's landmarks, in the layer over it.
				expect(
					(await axe.run(document.body, { rules: { region: { enabled: false } } })).violations,
				).toEqual([]);
			}
		} finally {
			document.documentElement.classList.remove('dark');
		}
	});

	const LONG_NAME = 'The Great Northern Forest of Everlasting Twilight and Mist';
	/** Long enough that what it is, after it, is cut, but short enough to be read whole. */
	const FITS_BUT_NOT_ITS_KIND = 'The Northern Forest of Ashwater';
	const UNBROKEN_NAME = 'Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch';
	const inside = (inner: Element, outer: Element) => {
		const a = inner.getBoundingClientRect();
		const b = outer.getBoundingClientRect();
		return a.left >= b.left && a.right <= b.right && a.width > 0;
	};
	const cutToOneLine = (text: Element) => {
		const box = text as HTMLElement;
		const lineHeightPx = Number.parseFloat(getComputedStyle(box).lineHeight);
		return box.scrollWidth > box.clientWidth && box.getBoundingClientRect().height <= lineHeightPx;
	};

	it('lights the whole row under the pointer, the arrow with it, and darkens the arrow alone', async () => {
		await import('../../routes/layout.css');
		const editor = await shown();
		await described(editor, WEST, 'Greywood');
		editor.select(undefined);
		const style = (element: Element) => getComputedStyle(element);
		const colorOf = (token: string) => {
			const probe = document.body.appendChild(document.createElement('div'));
			probe.style.color = `var(--${token})`;
			const color = style(probe).color;
			probe.remove();
			return color;
		};
		const lit = () => {
			const probe = document.body.appendChild(document.createElement('div'));
			probe.style.backgroundColor = 'var(--surface-hover)';
			const color = style(probe).backgroundColor;
			probe.remove();
			return color;
		};
		const item = row('Greywood').element().closest('li')?.firstElementChild;
		const arrow = () => detailsArrow('Greywood').element();
		expect(item).toBeTruthy();
		await row('Greywood').hover();
		await expect.poll(() => item && style(item).backgroundColor).toBe(lit());
		expect(style(arrow()).color).toBe(colorOf('fg-muted'));
		await detailsArrow('Greywood').hover();
		await expect.poll(() => item && style(item).backgroundColor).toBe(lit());
		await expect.poll(() => style(arrow()).color).toBe(colorOf('fg'));
		expect(style(arrow()).backgroundColor).toBe('rgba(0, 0, 0, 0)');
	});

	it('cuts a long name short and keeps its marks in the row', async () => {
		await import('../../routes/layout.css');
		const editor = await shown();
		editor.hideName(await name(editor, WEST, LONG_NAME), true);
		await expect.poll(() => markOf('The Great', 'eye-off')).toBeTruthy();
		const rowButton = row('The Great').element();
		expect(inside(markOf('The Great', 'eye-off') as Element, rowButton)).toBe(true);
		expect(cutToOneLine(group('Cover').getByText(LONG_NAME, { exact: true }).element())).toBe(true);
	});

	// Regression: a name read whole showed itself again when pointed at, as what it is was cut after it.
	it('shows a row’s name and what it is together where either is cut, and nothing where both show', async () => {
		await import('../../routes/layout.css');
		const editor = await shown();
		await name(editor, WEST, FITS_BUT_NOT_ITS_KIND);
		// This name is shorter than its kind, and neither should be cut.
		await name(editor, EAST, SHORT_NAME);
		editor.select(undefined);
		const reveal = () => document.querySelector('[data-slot="reveal"]')?.textContent?.trim();
		const parts = (text: string) =>
			Array.from(row(text).element().querySelectorAll<HTMLElement>(':scope > span > span'));
		const [title, kind] = parts(FITS_BUT_NOT_ITS_KIND);
		// The name is cut and the kind stays whole. The other way round, a long name left one letter of the kind.
		expect(title && title.scrollWidth > title.clientWidth).toBe(true);
		expect(kind && kind.scrollWidth <= kind.clientWidth).toBe(true);
		await row(FITS_BUT_NOT_ITS_KIND).hover({ position: { x: 20, y: 8 } });
		await expect.poll(reveal).toBe(`${FITS_BUT_NOT_ITS_KIND}, Forest`);
		await row(SHORT_NAME).hover({ position: { x: 20, y: 8 } });
		await expect.poll(reveal).toBeUndefined();
	});

	it('cuts an unplaced name to one line inside its card, as a row does', async () => {
		await import('../../routes/layout.css');
		const editor = await shown();
		await area(editor, BARE, UNBROKEN_NAME);
		editor.tool = 'zone';
		editor.zoneMode = 'clear';
		editor.stroke(toolById('zone'), [square(BARE, 200_000)], CORRIDOR_M);
		await derived(editor);
		const unplaced = group('Unplaced');
		await expect.element(unplaced).toBeVisible();
		const text = unplaced.getByText(UNBROKEN_NAME, { exact: true }).element();
		const card = text.closest('li');
		expect(card && inside(text, card)).toBe(true);
		expect(cutToOneLine(text)).toBe(true);
	});

	it('is the order Details are paged through in, round its ends', async () => {
		const editor = await villagesEditor();
		await render(EditorPart, { component: OutlinePanel, editor });
		const rows = () =>
			[...document.querySelectorAll<HTMLElement>('[data-row]')].map((row) => row.dataset.row);
		await expect.poll(() => rows().length).toBeGreaterThan(1);
		const walk = () => {
			const seen = rows().map(() => {
				editor.stepDetails(1);
				return editor.detailsId;
			});
			return [seen.at(-1), ...seen.slice(0, -1)];
		};
		editor.stepDetails(1);
		expect(editor.detailsId).toBeUndefined();
		editor.openDetails(rows()[0] ?? '');
		expect(walk()).toEqual(rows());
		editor.stepDetails(-1);
		expect(editor.detailsId).toBe(rows().at(-1));
		await page.getByRole('button', { name: 'Next', exact: true }).click();
		expect(editor.detailsId).toBe(rows()[0]);
		await page.getByRole('button', { name: 'Previous', exact: true }).click();
		expect(editor.detailsId).toBe(rows().at(-1));
	});

	describe('of a world with many names', () => {
		const COUNT = 300;
		const id = (k: number) => `e_town_${String(k).padStart(3, '0')}`;
		const drawn = () => [...document.querySelectorAll<HTMLElement>('[data-row]')];

		async function manyNamed(engine = immediateEngine): Promise<Editor> {
			await import('../../routes/layout.css');
			const world = testWorld();
			world.doc.transact(() => {
				for (let k = 0; k < COUNT; k++) {
					placePoint(world.session, {
						entityId: id(k),
						featureId: `f_${k}`,
						kind: 'settlement',
						classId: 'village',
						name: `Town ${String(k).padStart(3, '0')}`,
						at: { x: (k % 20) * 100_000, y: Math.floor(k / 20) * 100_000 },
					});
				}
			});
			const editor = new Editor(world, engine);
			editor.stage = 'places';
			await derived(editor);
			await render(EditorPart, { component: OutlinePanel, editor });
			await expect.poll(() => drawn().length).toBeGreaterThan(0);
			return editor;
		}

		it('draws only the rows near those that show, and pages through every name', async () => {
			const editor = await manyNamed();
			expect(drawn().length).toBeLessThan(COUNT / 2);
			expect(editor.outlineIds).toEqual(Array.from({ length: COUNT }, (_, k) => id(k)));
			expect(drawn()[0]?.getAttribute('aria-setsize')).toBe(String(COUNT));
		});

		it('brings the row of a name selected on the map into view from far down the list', async () => {
			const editor = await manyNamed();
			const last = id(COUNT - 1);
			expect(document.querySelector(`[data-row="${last}"]`)).toBeNull();
			editor.select(last);
			const shows = () => {
				const row = document.querySelector(`[data-row="${last}"]`)?.getBoundingClientRect();
				const view = panel().element().getBoundingClientRect();
				return row !== undefined && row.top > view.top && row.bottom < view.bottom;
			};
			await expect.poll(shows).toBe(true);
			await expect.element(row('Town 299')).toHaveAttribute('aria-current', 'true');
		});

		it('lists the names once for an edit, and not again when the map shows it', async () => {
			const held = heldEngine();
			const editor = await manyNamed(held.engine);
			held.hold();
			editor.rename(id(7));
			editor.commitName('Aldmark');
			await tick();
			const ids = editor.outlineIds;
			expect(ids[0]).toBe(id(7));
			held.free();
			await derived(editor);
			await tick();
			expect(editor.outlineIds).toBe(ids);
		});

		it('lists nothing while it is closed, and everything once it is open again', async () => {
			const editor = await manyNamed();
			const ids = editor.outlineIds;
			editor.outlineOpen = false;
			editor.removeName(id(7));
			await derived(editor);
			await tick();
			expect(editor.outlineIds).toBe(ids);
			editor.outlineOpen = true;
			await expect.poll(() => editor.outlineIds.length).toBe(COUNT - 1);
		});
	});

	describe('its search', () => {
		const field = () => page.getByRole('textbox', { name: 'Search outline' });
		const rows = () =>
			[...document.querySelectorAll<HTMLElement>('[data-row]')].map((each) => each.dataset.row);

		async function searched() {
			const editor = await villagesEditor();
			for (const [k, piece] of ['Banner', 'Arrow'].entries()) {
				placePiece(editor.world.session, {
					entityId: `e_piece_${k}`,
					featureId: `f_piece_${k}`,
					classId: 'army',
					name: piece,
					at: { x: k * 10_000, y: 0 },
				});
			}
			await render(EditorPart, { component: OutlinePanel, editor });
			await expect.poll(() => rows().length).toBeGreaterThan(3);
			const every = rows();
			await button('Search outline').click();
			await expect.element(field()).toHaveFocus();
			return { editor, every };
		}

		it('narrows the list by name or by kind, keeps its order, and passes axe', async () => {
			const { editor, every } = await searched();
			await userEvent.keyboard('HOLT');
			await expect.poll(rows).toEqual(['e_holt']);
			await field().fill('arm');
			const armies = every.filter((id) => id?.startsWith('e_piece_'));
			expect(armies).toHaveLength(2);
			await expect.poll(rows).toEqual(armies);
			// Details are paged through as the list stands.
			await expect.poll(() => editor.outlineIds).toEqual(rows());
			expect(
				(await axe.run(document.body, { rules: { region: { enabled: false } } })).violations,
			).toEqual([]);
		});

		it('finds a row by what else its thing is known as, and says so on the row', async () => {
			const { editor } = await searched();
			writeDetails(editor.world.session, {
				id: 'e_holt',
				fields: { aka: { text: 'The Grey Harbor' } },
			});
			await userEvent.keyboard('grey');
			await expect.poll(rows).toEqual(['e_holt']);
			await expect.element(row('Holt')).toHaveTextContent('Holt Also known as The Grey Harbor');
			await field().fill('holt');
			await expect.element(row('Holt')).not.toHaveTextContent('Holt Also known as The Grey Harbor');
		});

		it('says so where nothing matches, and Escape lists everything again', async () => {
			const { every } = await searched();
			await userEvent.keyboard('zzz');
			await expect.element(page.getByText('Nothing matches “zzz”.')).toBeVisible();
			expect(rows()).toEqual([]);
			await userEvent.keyboard('{Escape}');
			await expect.element(field()).not.toBeInTheDocument();
			await expect.element(button('Search outline')).toHaveFocus();
			expect(rows()).toEqual(every);
		});

		it('selects the first match on Enter, and starts afresh once the outline is opened again', async () => {
			const { editor, every } = await searched();
			await userEvent.keyboard('holt{Enter}');
			expect(editor.selectedId).toBe('e_holt');
			editor.outlineOpen = false;
			await expect.element(panel()).not.toBeInTheDocument();
			editor.outlineOpen = true;
			await expect.poll(rows).toEqual(every);
			await expect.element(field()).not.toBeInTheDocument();
		});
	});
});
