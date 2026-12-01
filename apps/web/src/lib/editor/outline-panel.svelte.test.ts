import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import OutlinePanel from './outline-panel.svelte';
import { toolById } from './tools';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const FOREST = { layer: 'cover', value: 'forest' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const FOREST_HALF_M = 60_000;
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
const group = (name: string) => page.getByRole('region', { name, exact: true });
const row = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}\\b`) });
const button = (name: string) => page.getByRole('button', { name, exact: true });

describe('outline panel', () => {
	it('says how to name something while nothing is named', async () => {
		await shown();
		await expect.element(panel()).toBeVisible();
		await expect.element(page.getByText(/Nothing is named yet/)).toBeVisible();
		expect(page.getByRole('listitem').elements()).toHaveLength(0);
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
		await expect.element(page.getByText(/Nothing is named yet/)).not.toBeInTheDocument();
		const headings = page
			.getByRole('heading', { level: 3 })
			.elements()
			.map((heading) => heading.textContent?.trim());
		expect(headings).toEqual(['Land', 'Water', 'Cover']);
		const rows = (name: string) =>
			Array.from(group(name).element().querySelectorAll('li')).map((item) =>
				item.querySelector('button')?.textContent?.replace(/\s+/g, ' ').trim(),
			);
		// Within a kind, by name.
		expect(rows('Cover')).toEqual(['Ashenwood Forest', 'Greywood Forest']);
		expect(rows('Land')).toEqual(['Aldmark Land']);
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
		await expect.element(page.getByText(/Nothing is named yet/)).toBeVisible();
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
			Array.from(item.querySelectorAll('button span:not(.sr-only)'))
				.map((span) => span.textContent?.trim())
				.filter((text) => text)
				.join(' '),
		);
		expect(rows).toEqual(['Ashen March Area', 'Hyrule Field Area']);
		await row('Hyrule Field').click();
		expect(editor.selectedId).toBe(field);
		await button('Rename Hyrule Field').click();
		expect(editor.naming).toEqual({ entityId: field });
		editor.cancelNaming();
		await button('Remove the name Hyrule Field').click();
		await expect.element(row('Hyrule Field')).not.toBeInTheDocument();
		expect(editor.zones.map(({ id }) => id)).not.toContain(field);
	});

	it('offers to paint an area’s ground again when none of it is left, where a seed’s name is placed', async () => {
		const editor = await shown();
		const field = await area(editor, BARE, 'Hyrule Field');
		editor.tool = 'zone';
		editor.zoneMode = 'erase';
		editor.stroke(toolById('zone'), [square(BARE, 200_000)], CORRIDOR_M);
		await derived(editor);
		await expect.element(group('Unplaced')).toBeVisible();
		await expect.element(page.getByText('No area where it was.')).toBeVisible();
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
		editor.zoneMode = 'erase';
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
		await expect.element(page.getByText('No cover where it was.')).toBeVisible();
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

describe('outline panel, where the world is only viewed', () => {
	it('says where names are given while nothing is named', async () => {
		const editor = await shown();
		editor.stage = 'view';
		await expect
			.element(page.getByText(/Nothing is named yet\. Names are given in Places\./))
			.toBeVisible();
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
	});

	it('lists a name with nothing to hold on to, without offering to place or remove it', async () => {
		const editor = await shown();
		const id = await name(editor, WEST, 'Greywood');
		editor.paint({ layer: 'cover', value: null }, [square(WEST, FOREST_HALF_M * 2)], CORRIDOR_M);
		await derived(editor);
		editor.stage = 'view';
		await expect.element(group('Unplaced')).toBeVisible();
		await expect.element(page.getByText('No cover where it was.')).toBeVisible();
		await expect.element(page.getByText(/What these named is gone from the map\./)).toBeVisible();
		await expect.element(page.getByText(/Place a name on another/)).not.toBeInTheDocument();
		await expect.element(button('Place Greywood')).not.toBeInTheDocument();
		await expect.element(button('Remove the name Greywood')).not.toBeInTheDocument();
		expect(editor.entity(id)?.name).toBe('Greywood');
	});

	it('has no accessibility violations, empty, listing names, and with one unplaced', async () => {
		const editor = await shown();
		editor.stage = 'view';
		await expect.element(page.getByText(/Nothing is named yet/)).toBeVisible();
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
