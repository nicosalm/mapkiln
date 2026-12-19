import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { RoomConnection } from '../sync/room-connection.svelte';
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

/** The button that opens a name's description under its row. */
const disclosure = (name: string) =>
	page.getByRole('button', { name: `Description of ${name}`, exact: true });
/** A name's description as its row shows it, while it is open. */
const shownOf = (id: string) =>
	document.querySelector(`[data-row="${id}"] [data-slot="outline-description"]`)?.textContent;
/** A thing mentioned in a description that is open, as a link to it. */
const mention = (name: string) => page.getByRole('button', { name, exact: true });
const rowButton = (id: string) => document.querySelector(`[data-row="${id}"] button`);

describe('outline panel, descriptions', () => {
	it('opens a name’s description under its row, where it has one, and selects nothing by it', async () => {
		const editor = await shown();
		const greywood = await name(editor, WEST, 'Greywood');
		await name(editor, EAST, 'Ashenwood');
		editor.describe(greywood, [{ text: 'Old oaks.' }]);
		editor.select(undefined);
		await expect.element(disclosure('Greywood')).toHaveAttribute('aria-expanded', 'false');
		// A name with nothing said of it has nothing to open.
		await expect.element(disclosure('Ashenwood')).not.toBeInTheDocument();
		expect(shownOf(greywood)).toBeUndefined();
		const view = editor.view;
		await disclosure('Greywood').click();
		await expect.element(disclosure('Greywood')).toHaveAttribute('aria-expanded', 'true');
		expect(shownOf(greywood)).toBe('Old oaks.');
		const opened = disclosure('Greywood').element().getAttribute('aria-controls') ?? '';
		expect(document.getElementById(opened)?.textContent).toBe('Old oaks.');
		expect(editor.selectedId).toBeUndefined();
		expect(editor.view).toBe(view);
		await disclosure('Greywood').click();
		await expect.element(disclosure('Greywood')).toHaveAttribute('aria-expanded', 'false');
		expect(shownOf(greywood)).toBeUndefined();
	});

	it('follows a mention to what it names: selects it, brings it into view, opens its description and takes the keyboard to its row', async () => {
		const editor = await shown();
		const greywood = await name(editor, WEST, 'Greywood');
		const ashenwood = await name(editor, EAST, 'Ashenwood');
		editor.describe(greywood, [
			{ text: 'West of ' },
			{ mention: ashenwood, name: 'Ashenwood' },
			{ text: '.' },
		]);
		editor.describe(ashenwood, [{ text: 'Burnt in the war.' }]);
		editor.select(undefined);
		editor.view = { ...editor.view, centerX: 3_000_000, magnification: 8 };
		await disclosure('Greywood').click();
		expect(shownOf(greywood)).toBe('West of Ashenwood.');
		await mention('Ashenwood').click();
		expect(editor.selectedId).toBe(ashenwood);
		expect(editor.view.centerX).toBeCloseTo(EAST.x, -3);
		await expect.poll(() => shownOf(ashenwood)).toBe('Burnt in the war.');
		await expect.poll(() => document.activeElement).toBe(rowButton(ashenwood));
		// The description it was followed from stays open.
		expect(shownOf(greywood)).toBe('West of Ashenwood.');
	});

	it('follows a mention by the name its thing bears now, and leaves a thing gone since as words', async () => {
		const editor = await shown();
		const greywood = await name(editor, WEST, 'Greywood');
		const ashenwood = await name(editor, EAST, 'Ashenwood');
		editor.describe(greywood, [{ text: 'West of ' }, { mention: ashenwood, name: 'Ashenwood' }]);
		editor.rename(ashenwood);
		editor.commitName('Cinderwood');
		await disclosure('Greywood').click();
		await expect.element(mention('Cinderwood')).toBeVisible();
		editor.removeName(ashenwood);
		await expect.element(mention('Cinderwood')).not.toBeInTheDocument();
		expect(shownOf(greywood)).toBe('West of Cinderwood, no longer on the map');
	});

	it('is read and followed from the keyboard, after the row and its buttons', async () => {
		const editor = await shown();
		const greywood = await name(editor, WEST, 'Greywood');
		const ashenwood = await name(editor, EAST, 'Ashenwood');
		editor.describe(greywood, [{ text: 'West of ' }, { mention: ashenwood, name: 'Ashenwood' }]);
		editor.select(undefined);
		(rowButton(greywood) as HTMLElement).focus();
		await userEvent.keyboard('{Tab}{Tab}{Tab}');
		await expect.element(disclosure('Greywood')).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		expect(shownOf(greywood)).toBe('West of Ashenwood');
		await userEvent.keyboard('{Tab}');
		await expect.element(mention('Ashenwood')).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		expect(editor.selectedId).toBe(ashenwood);
		await expect.poll(() => document.activeElement).toBe(rowButton(ashenwood));
	});

	it('shows a name with nothing to hold on to its description too, where no pointer reaches it', async () => {
		const editor = await shown();
		const id = await name(editor, WEST, 'Greywood');
		editor.describe(id, [{ text: 'Felled long ago.' }]);
		editor.paint({ layer: 'cover', value: null }, [square(WEST, FOREST_HALF_M * 2)], CORRIDOR_M);
		await derived(editor);
		await expect.element(group('Unplaced')).toBeVisible();
		await disclosure('Greywood').click();
		expect(shownOf(id)).toBe('Felled long ago.');
	});

	it('is read and followed where the world is only viewed', async () => {
		const editor = await shown();
		const greywood = await name(editor, WEST, 'Greywood');
		const ashenwood = await name(editor, EAST, 'Ashenwood');
		editor.describe(greywood, [{ text: 'West of ' }, { mention: ashenwood, name: 'Ashenwood' }]);
		editor.select(undefined);
		editor.stage = 'view';
		await disclosure('Greywood').click();
		await mention('Ashenwood').click();
		expect(editor.selectedId).toBe(ashenwood);
	});

	it('has no accessibility violations with a description open, edited or only viewed', async () => {
		const editor = await shown();
		const greywood = await name(editor, WEST, 'Greywood');
		const ashenwood = await name(editor, EAST, 'Ashenwood');
		editor.describe(greywood, [{ text: 'West of ' }, { mention: ashenwood, name: 'Ashenwood' }]);
		await disclosure('Greywood').click();
		await expect.element(mention('Ashenwood')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		editor.stage = 'view';
		await expect.element(mention('Ashenwood')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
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
			.element(page.getByText(/Nothing is named yet\. Names are given in Places\./))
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
		await expect.element(page.getByText('Nothing is named yet.', { exact: true })).toBeVisible();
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

// Last in the file: the app's stylesheet, once loaded, stays for every test after.
describe('outline panel, as the app styles it', () => {
	// Regression: a selected row's tint ran under its open description, where the ember of a
	// link fell short of what small text needs against it (4.3 to 1).
	it('keeps a selected name’s description and the links in it readable, in both themes', async () => {
		await import('../../routes/layout.css');
		const editor = await shown();
		const greywood = await name(editor, WEST, 'Greywood');
		const ashenwood = await name(editor, EAST, 'Ashenwood');
		editor.describe(greywood, [{ text: 'West of ' }, { mention: ashenwood, name: 'Ashenwood' }]);
		editor.select(greywood);
		await disclosure('Greywood').click();
		await expect.element(mention('Ashenwood')).toBeVisible();
		try {
			for (const dark of [false, true]) {
				document.documentElement.classList.toggle('dark', dark);
				await Promise.all(document.getAnimations().map((animation) => animation.finished));
				expect((await axe.run(document.body)).violations).toEqual([]);
			}
		} finally {
			document.documentElement.classList.remove('dark');
		}
	});
});
