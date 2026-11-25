// The app's own styles: where the pointer and the tags sit, and what takes a click, is CSS.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { KEY_POINTER_LEAP_PX, KEY_POINTER_STEP_PX } from './config';
import { Editor } from './editor.svelte';
import MapCanvas from './map-canvas.svelte';
import type { Point } from './view';

const LAND = { layer: 'surface', value: 'land' } as const;
const FOREST = { layer: 'cover', value: 'forest' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 400_000;
const FOREST_HALF_M = 60_000;
const WEST = { x: -150_000, y: 0 };
const BARE = { x: 150_000, y: 0 };
/** Close enough that the forest is many steps of the keyboard's pointer across. */
const MAGNIFICATION = 16;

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

/** A rainless land with a forest, seen close, with one point of it in the middle of the canvas. */
async function shown(center: Point = BARE): Promise<Editor> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square({ x: 0, y: 0 }, LAND_HALF_M)], CORRIDOR_M);
	editor.paint(FOREST, [square(WEST, FOREST_HALF_M)], CORRIDOR_M);
	editor.stage = 'places';
	await derived(editor);
	const page = editor.pageOf(center);
	editor.view = { centerX: page.x, centerY: page.y, magnification: MAGNIFICATION };
	render(MapCanvas, { editor, spaceHeld: false });
	return editor;
}

const canvas = () => page.getByRole('application', { name: 'Map canvas' });
const field = (name: string) => page.getByRole('textbox', { name, exact: true });
const tag = (name: string) => page.getByRole('button', { name, exact: true, includeHidden: true });
const cue = () => document.querySelector('[data-slot="point-cue"]')?.textContent?.trim();
const keyPointer = () => document.querySelector<HTMLElement>('[data-slot="key-pointer"]');
const focusCanvas = () => (canvas().element() as HTMLElement).focus();

async function nameByKeyboard(text: string, noun = 'land'): Promise<void> {
	focusCanvas();
	await userEvent.keyboard('{ArrowRight}{Enter}');
	await expect.element(field(`Name this ${noun}`)).toHaveFocus();
	await userEvent.keyboard(`${text}{Enter}`);
}

describe('map canvas, naming', () => {
	it('takes the keyboard: the arrows move a pointer that says what it is over', async () => {
		const editor = await shown();
		expect(keyPointer()).toBeNull();
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => cue()).toBe('Name this land');
		const { widthPx, heightPx } = editor.viewport;
		const at = keyPointer()?.getBoundingClientRect();
		const host = canvas().element().getBoundingClientRect();
		expect((at?.left ?? 0) + (at?.width ?? 0) / 2 - host.left).toBeCloseTo(
			widthPx / 2 + KEY_POINTER_STEP_PX,
			0,
		);
		expect((at?.top ?? 0) + (at?.height ?? 0) / 2 - host.top).toBeCloseTo(heightPx / 2, 0);
		// The keyboard gone elsewhere, its pointer goes too, and says no more.
		(canvas().element() as HTMLElement).blur();
		await expect.poll(() => keyPointer()).toBeNull();
		expect(editor.pointed).toBeUndefined();
	});

	it('moves the map under the pointer at the canvas’s edge, so the pointer reaches all of it', async () => {
		const editor = await shown();
		focusCanvas();
		const before = editor.view.centerX;
		const leaps = Math.ceil(editor.viewport.widthPx / 2 / KEY_POINTER_LEAP_PX) + 2;
		await userEvent.keyboard(`{Shift>}${'{ArrowRight}'.repeat(leaps)}{/Shift}`);
		expect(editor.view.centerX).toBeGreaterThan(before);
		const at = keyPointer()?.getBoundingClientRect();
		expect((at?.left ?? 0) + (at?.width ?? 0) / 2).toBeLessThanOrEqual(
			canvas().element().getBoundingClientRect().right,
		);
	});

	it('names what the pointer is over on Enter, and shows the name as a tag', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Aldmark']);
		await expect.element(tag('Aldmark')).toBeInTheDocument();
		await expect.element(field('Name this land')).not.toBeInTheDocument();
		// The keyboard is back on the map, and what was named is selected.
		await expect.element(canvas()).toHaveFocus();
		expect(editor.selectedId).toBe(editor.entities[0]?.id);
	});

	it('gives up a name on Escape, and keeps what was typed when the field is left', async () => {
		const editor = await shown();
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		await expect.element(field('Name this land')).toHaveFocus();
		await userEvent.keyboard('Nowhere{Escape}');
		await expect.element(field('Name this land')).not.toBeInTheDocument();
		expect(editor.entities).toEqual([]);
		await expect.element(canvas()).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect.element(field('Name this land')).toHaveFocus();
		await userEvent.keyboard('Aldmark');
		(field('Name this land').element() as HTMLElement).blur();
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Aldmark']);
	});

	it('renames the selected name on F2 and removes it on Delete', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		await expect.element(canvas()).toHaveFocus();
		await userEvent.keyboard('{F2}');
		const renaming = field('Name of this land');
		await expect.element(renaming).toHaveFocus();
		await expect.element(renaming).toHaveValue('Aldmark');
		// Its tag makes way for the field while the name is typed.
		await expect.element(tag('Aldmark')).not.toBeInTheDocument();
		await userEvent.keyboard('Eldmark{Enter}');
		await expect.poll(() => editor.entities.map(({ name }) => name)).toEqual(['Eldmark']);
		await expect.element(canvas()).toHaveFocus();
		await userEvent.keyboard('{Delete}');
		expect(editor.entities).toEqual([]);
		await expect.element(tag('Eldmark')).not.toBeInTheDocument();
	});

	it('says which of the things under the pointer a name is for, and names the one chosen', async () => {
		const editor = await shown(WEST);
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		await expect.element(field('Name this forest')).toHaveFocus();
		const choice = (name: string) => page.getByRole('radio', { name, exact: true });
		await expect.element(choice('Forest')).toBeChecked();
		await choice('Land').click();
		await expect.element(field('Name this land')).toHaveFocus();
		await userEvent.keyboard('Aldmark{Enter}');
		await expect.poll(() => editor.entities).toMatchObject([{ type: 'landmass', name: 'Aldmark' }]);
	});

	it('selects a name by a click on its tag, and types another for it on a second', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		editor.select(undefined);
		await tag('Aldmark').click();
		expect(editor.selectedId).toBe(editor.entities[0]?.id);
		await tag('Aldmark').dblClick();
		await expect.element(field('Name of this land')).toHaveFocus();
	});

	it('keeps the tags out of the way while the land is shaped: dimmed, and not for clicking', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		const style = () => getComputedStyle(tag('Aldmark').element());
		expect(style().pointerEvents).toBe('auto');
		editor.stage = 'terrain';
		await expect.poll(() => style().pointerEvents).toBe('none');
		expect(Number(style().opacity)).toBeLessThan(1);
		// The keyboard has nothing to do there: no tool of that stage points, so the canvas takes no focus.
		await expect.element(canvas()).not.toHaveAttribute('tabindex');
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}');
		expect(keyPointer()).toBeNull();
	});

	it('has no accessibility violations, with a name on the map and another being typed', async () => {
		const editor = await shown();
		await nameByKeyboard('Aldmark');
		await expect.element(tag('Aldmark')).toBeInTheDocument();
		expect((await axe.run(document.body)).violations).toEqual([]);
		editor.rename();
		await expect.element(field('Name of this land')).toHaveFocus();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});

/** The same land with its forest named Greywood, seen in the stage where the world is only viewed. */
async function viewed(center: Point = BARE): Promise<{ editor: Editor; forest: string }> {
	const editor = await shown(center);
	await editor.clickAt(editor.pageOf(WEST));
	editor.commitName('Greywood');
	await derived(editor);
	const forest = editor.selectedId ?? '';
	editor.select(undefined);
	editor.stage = 'view';
	return { editor, forest };
}

describe('map canvas, where the world is only viewed', () => {
	it('says the name of what the pointer is over, and nothing over what has none', async () => {
		const { editor } = await viewed(WEST);
		focusCanvas();
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => cue()).toBe('Greywood, forest');
		// The land the forest stands on has no name: a click there would do nothing, and nothing is said.
		const bare = editor.pageOf(BARE);
		editor.view = { ...editor.view, centerX: bare.x, centerY: bare.y };
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => editor.pointed?.found).toEqual([]);
		expect(cue()).toBeUndefined();
	});

	it('selects what is named on Enter, and neither names, renames nor removes', async () => {
		const { editor, forest } = await viewed(WEST);
		focusCanvas();
		// With no pointer on the map yet, Enter has nothing to select and types no name.
		await userEvent.keyboard('{Enter}');
		expect(editor.naming).toBeUndefined();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		await expect.poll(() => editor.selectedId).toBe(forest);
		await userEvent.keyboard('{F2}');
		await expect.element(field('Name of this forest')).not.toBeInTheDocument();
		await userEvent.keyboard('{Delete}');
		expect(editor.entity(forest)?.name).toBe('Greywood');
		await expect.element(tag('Greywood')).toBeInTheDocument();
	});

	it('selects a name by a click on its tag, and types no other for it on a second', async () => {
		const { editor, forest } = await viewed(WEST);
		expect(getComputedStyle(tag('Greywood').element()).pointerEvents).toBe('auto');
		await tag('Greywood').click();
		expect(editor.selectedId).toBe(forest);
		await tag('Greywood').dblClick();
		expect(editor.naming).toBeUndefined();
		await expect.element(field('Name of this forest')).not.toBeInTheDocument();
	});

	it('tells assistive technology what the keys do there, and nothing of the keys that change a name', async () => {
		const { editor } = await viewed();
		const hint = () =>
			(
				document.getElementById(canvas().element().getAttribute('aria-describedby') ?? '')
					?.textContent ?? ''
			).replace(/\s+/g, ' ');
		expect(hint()).toMatch(/Enter selects what is named/);
		expect(hint()).not.toMatch(/F2|Delete|renames|removes/);
		editor.stage = 'places';
		await expect.poll(() => hint()).toMatch(/F2 renames the selected name and Delete removes it/);
	});

	it('has no accessibility violations, with a name selected', async () => {
		const { editor, forest } = await viewed(WEST);
		editor.select(forest);
		await expect.element(tag('Greywood')).toBeInTheDocument();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
