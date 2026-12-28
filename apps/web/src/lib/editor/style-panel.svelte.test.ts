import '../../routes/layout.css';
import { DEFAULT_STYLE, parchmentStyle, STYLE_PACKS } from '@map/packs';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import DockedPart from '../testing/docked-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import StylePanelPart from '../testing/style-panel-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import { worldToScreen } from './view';

function shown(): Editor {
	const editor = new Editor(testWorld(), immediateEngine);
	render(EditorPart, { component: StylePanelPart, editor });
	return editor;
}

const panel = () => page.getByRole('region', { name: 'Style settings', exact: true });
const choice = (name: string) => page.getByRole('radio', { name, exact: true });
const part = (name: string) => page.getByRole('switch', { name, exact: true });
const TYPEFACES = ['sans', 'serif', 'hand'];
const PARTS = ['Frame', 'Title', 'Compass', 'Scale bar', 'Legend'];

describe('style panel', () => {
	// Regression: the compass and the legend stand at the map's right, where the panel covered them,
	// so their switches seemed to do nothing.
	it('shows a decoration turned on beside the panel, and fits the canvas again once it closes', async () => {
		await page.viewport(1280, 720);
		const editor = new Editor(testWorld(), immediateEngine);
		render(EditorPart, { component: DockedPart, editor });
		await expect.element(panel()).toBeVisible();
		await part('Compass').click();
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		const rose = editor.scene?.sheet?.marks.find(({ id }) => id === 'sheet/north');
		if (!rose) throw new Error('no compass is drawn');
		const canvas = page.getByRole('application', { name: 'Map canvas' }).element();
		const roseX = () => worldToScreen(rose, editor.view, editor.bounds, editor.viewport).x;
		const panelX =
			panel().element().getBoundingClientRect().left - canvas.getBoundingClientRect().left;
		await expect.poll(roseX).toBeLessThan(panelX);
		await page.getByRole('button', { name: 'Close style settings' }).click();
		await expect.poll(roseX).toBeGreaterThan(panelX);
		expect(editor.view).toMatchObject({ centerX: 0, magnification: 1 });
	});

	it('offers every style, each shown by its own paper, and the world’s own chosen', async () => {
		shown();
		for (const { name, id, palette } of STYLE_PACKS) {
			await expect.element(choice(name)).toBeVisible();
			const swatch = document.querySelector(`[data-style-swatch="${id}"]`);
			expect(swatch?.innerHTML).toContain(palette.light.paper);
		}
		await expect.element(choice(DEFAULT_STYLE.name)).toBeChecked();
		await expect.element(choice(parchmentStyle.name)).not.toBeChecked();
	});

	// Joined, the options of a group share one foot; these stand apart, each on its own.
	it('holds the chosen style down, off its foot, where the others stand on theirs', async () => {
		shown();
		const shadowOf = (name: string) => getComputedStyle(choice(name).element()).boxShadow;
		await expect.element(choice(DEFAULT_STYLE.name)).toBeChecked();
		await expect.poll(() => shadowOf(DEFAULT_STYLE.name)).not.toContain('0px 2px 0px 0px');
		expect(shadowOf(parchmentStyle.name)).toContain('0px 2px 0px 0px');
	});

	it('draws the world in the style chosen, one undo step each, and none for the style it has', async () => {
		const editor = shown();
		await choice('Parchment').click();
		expect(editor.style).toBe(parchmentStyle);
		await expect.element(choice('Parchment')).toBeChecked();
		// Pressed again, the chosen style stays chosen.
		await choice('Parchment').click();
		await expect.element(choice('Parchment')).toBeChecked();
		await choice('Ink').click();
		expect(editor.style.name).toBe('Ink');
		editor.undo();
		expect(editor.style).toBe(parchmentStyle);
		editor.undo();
		expect(editor.style).toBe(DEFAULT_STYLE);
		expect(editor.canUndo).toBe(false);
	});

	it('derives the map in the style chosen', async () => {
		const editor = shown();
		await choice('Parchment').click();
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		expect(editor.sceneStyle).toBe(parchmentStyle);
		expect(editor.scene?.terrain.tint).toEqual(parchmentStyle.terrain.tint);
	});

	it('sets a new world’s names in the sans, and shows each typeface by letters drawn from its own face', async () => {
		const editor = shown();
		expect(editor.typeface).toBe('sans');
		await expect.element(choice('Sans')).toBeChecked();
		await expect.element(choice('Serif')).not.toBeChecked();
		await expect.element(choice('Hand-lettered')).not.toBeChecked();
		await expect.element(choice('1979')).not.toBeChecked();
		const mark = (typeface: string) =>
			document.querySelector(`[data-typeface-mark="${typeface}"] path`);
		for (const typeface of TYPEFACES) await expect.poll(() => mark(typeface)).not.toBeNull();
		const drawn = TYPEFACES.map((typeface) => mark(typeface)?.getAttribute('d') ?? '');
		expect(new Set(drawn).size).toBe(TYPEFACES.length);
	});

	it('sets the world’s names in the typeface chosen, one undo step each, and none for the one it has', async () => {
		const editor = shown();
		await choice('Sans').click();
		expect(editor.world.session.undo.canUndo()).toBe(false);
		await expect.element(choice('Sans')).toBeChecked();
		await choice('Serif').click();
		expect(editor.typeface).toBe('serif');
		await expect.element(choice('Serif')).toBeChecked();
		await choice('Hand-lettered').click();
		expect(editor.typeface).toBe('hand');
		await choice('1979').click();
		expect(editor.typeface).toBe('geometric');
		editor.undo();
		await expect.element(choice('Hand-lettered')).toBeChecked();
		editor.undo();
		await expect.element(choice('Serif')).toBeChecked();
		editor.undo();
		await expect.element(choice('Sans')).toBeChecked();
		editor.redo();
		expect(editor.typeface).toBe('serif');
	});

	it('derives the map in the typeface chosen: every name set in it', async () => {
		const editor = shown();
		await choice('Serif').click();
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		for (const label of editor.scene?.labels ?? []) expect(label.face).toMatch(/^kiln-serif-/);
	});

	it('shows nothing on a new world’s sheet, and turns each part on or off as one undo step', async () => {
		const editor = shown();
		for (const name of PARTS) await expect.element(part(name)).not.toBeChecked();
		await part('Scale bar').click();
		await part('Frame').click();
		// The parts are kept in the sheet's own order, whichever was turned on first.
		expect(editor.sheet).toEqual(['frame', 'scale']);
		await expect.element(part('Frame')).toBeChecked();
		await part('Scale bar').click();
		expect(editor.sheet).toEqual(['frame']);
		editor.undo();
		await expect.element(part('Scale bar')).toBeChecked();
		editor.undo();
		expect(editor.sheet).toEqual(['scale']);
	});

	it('derives the map with the parts shown: the frame round it and the world’s name over it', async () => {
		const editor = shown();
		await part('Frame').click();
		await part('Title').click();
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		const sheet = editor.scene?.sheet;
		expect(sheet?.marks.map(({ id }) => id)).toEqual(['sheet/frame']);
		expect(sheet?.labels.map(({ text }) => text)).toEqual(['TEST']);
		await part('Frame').click();
		await part('Title').click();
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		expect(editor.scene?.sheet).toBeUndefined();
	});

	it('fits the world to the canvas when a part is turned on, as the sheet lies round it, and not when one is turned off', async () => {
		const editor = shown();
		const closer = { centerX: 1_000_000, centerY: -500_000, magnification: 4 };
		editor.view = closer;
		await part('Frame').click();
		expect(editor.view).toEqual({ centerX: 0, centerY: 0, magnification: 1 });
		editor.view = closer;
		await part('Frame').click();
		expect(editor.view).toEqual(closer);
	});

	it('asks for a subtitle before showing one, and shows and clears it as one undo step each', async () => {
		const editor = shown();
		await part('Subtitle').click();
		const field = page.getByRole('textbox', { name: 'Subtitle' });
		await expect.element(field).toBeVisible();
		expect(editor.sheet).toEqual([]);
		await field.fill('The Western Kingdoms');
		await page.getByRole('button', { name: 'Save' }).click();
		expect(editor.subtitle).toBe('The Western Kingdoms');
		expect(editor.sheet).toEqual(['subtitle']);
		await expect.element(part('Subtitle')).toBeChecked();
		editor.undo();
		expect(editor.subtitle).toBe('');
		expect(editor.sheet).toEqual([]);
	});

	it('changes a subtitle’s words from its own row, once it has some, and hides it without losing them', async () => {
		const editor = shown();
		const edit = page.getByRole('button', { name: 'Edit subtitle' });
		await expect.element(edit).not.toBeInTheDocument();
		editor.setSubtitle('The Western Kingdoms');
		await expect.element(part('Subtitle')).toBeChecked();
		await part('Subtitle').click();
		expect(editor.sheet).toEqual([]);
		expect(editor.subtitle).toBe('The Western Kingdoms');
		await edit.click();
		await expect
			.element(page.getByRole('textbox', { name: 'Subtitle' }))
			.toHaveValue('The Western Kingdoms');
	});

	it('is worked from the keyboard: each group one stop of the Tab key, at what is chosen', async () => {
		const editor = shown();
		await userEvent.keyboard('{Tab}');
		await expect.element(page.getByRole('button', { name: 'Close style settings' })).toHaveFocus();
		await userEvent.keyboard('{Tab}');
		await expect.element(choice(DEFAULT_STYLE.name)).toHaveFocus();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		expect(editor.style).not.toBe(DEFAULT_STYLE);
		await userEvent.keyboard('{Tab}');
		await expect.element(choice('Sans')).toHaveFocus();
		await userEvent.keyboard('{ArrowDown} ');
		expect(editor.typeface).toBe('serif');
		await userEvent.keyboard('{Tab}');
		await expect.element(choice('Figures')).toHaveFocus();
		await userEvent.keyboard('{ArrowRight} ');
		expect(editor.pieceLook).toBe('token');
		await userEvent.keyboard('{Tab}');
		await expect.element(part('Title')).toHaveFocus();
		await userEvent.keyboard(' ');
		expect(editor.sheet).toEqual(['title']);
	});

	it('lists the title with its subtitle, then the compass, scale bar and legend, then the frame round them', () => {
		shown();
		const rows = panel().element().querySelectorAll('[data-part]');
		expect([...rows].map((row) => row.textContent?.trim())).toEqual([
			'Title',
			'Subtitle',
			'Compass',
			'Scale bar',
			'Legend',
			'Frame',
		]);
	});

	it('names its styles and its typefaces as groups, and its decorations as a part of the panel', async () => {
		shown();
		for (const name of ['Map style', 'Typeface', 'Pieces'])
			await expect.element(page.getByRole('group', { name })).toBeVisible();
		await expect.element(page.getByRole('region', { name: 'Decorations' })).toBeVisible();
	});

	it('closes by its button', async () => {
		shown();
		await page.getByRole('button', { name: 'Close style settings' }).click();
		await expect.element(panel()).not.toBeInTheDocument();
	});

	it('has no accessibility violations, with a style, a typeface and a part chosen', async () => {
		shown();
		await choice('Parchment').click();
		await choice('Serif').click();
		await part('Title').click();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
