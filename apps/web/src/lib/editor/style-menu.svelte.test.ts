import '../../routes/layout.css';
import { DEFAULT_STYLE, parchmentStyle, STYLE_PACKS } from '@map/packs';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import StyleMenu from './style-menu.svelte';

function shown(): Editor {
	const editor = new Editor(testWorld(), immediateEngine);
	render(EditorPart, { component: StyleMenu, editor });
	return editor;
}

const trigger = () => page.getByRole('button', { name: 'Style' });
const choice = (name: string) => page.getByRole('menuitemradio', { name, exact: true });
const part = (name: string) => page.getByRole('menuitemcheckbox', { name, exact: true });
const TYPEFACES = ['sans', 'serif', 'hand'];
const PARTS = ['Frame', 'Title', 'North arrow', 'Scale bar'];
/** The subtitle's row, which opens its submenu. */
const subtitleRow = () => page.getByRole('menuitem', { name: /^Subtitle/ });

describe('style menu', () => {
	it('offers every style, each shown by its own paper, and the world’s own chosen', async () => {
		shown();
		await trigger().click();
		for (const { name, id, palette } of STYLE_PACKS) {
			await expect.element(choice(name)).toBeVisible();
			const swatch = document.querySelector(`[data-style-swatch="${id}"]`);
			expect(swatch?.innerHTML).toContain(palette.light.paper);
		}
		await expect.element(choice(DEFAULT_STYLE.name)).toBeChecked();
		await expect.element(choice(parchmentStyle.name)).not.toBeChecked();
	});

	it('draws the world in the style chosen, one undo step each, and none for the style it has', async () => {
		const editor = shown();
		await trigger().click();
		await choice('Parchment').click();
		expect(editor.style).toBe(parchmentStyle);
		await expect.element(choice('Parchment')).toBeChecked();
		await choice('Parchment').click();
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
		await trigger().click();
		await choice('Parchment').click();
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		expect(editor.sceneStyle).toBe(parchmentStyle);
		expect(editor.scene?.terrain.tint).toEqual(parchmentStyle.terrain.tint);
	});

	it('sets a new world’s names in the sans, and shows each typeface by letters drawn from its own face', async () => {
		const editor = shown();
		expect(editor.typeface).toBe('sans');
		await trigger().click();
		await expect.element(choice('Sans')).toBeChecked();
		await expect.element(choice('Serif')).not.toBeChecked();
		await expect.element(choice('Hand-lettered')).not.toBeChecked();
		const mark = (typeface: string) =>
			document.querySelector(`[data-typeface-mark="${typeface}"] path`);
		for (const typeface of TYPEFACES) await expect.poll(() => mark(typeface)).not.toBeNull();
		const drawn = TYPEFACES.map((typeface) => mark(typeface)?.getAttribute('d') ?? '');
		expect(new Set(drawn).size).toBe(TYPEFACES.length);
	});

	it('sets the world’s names in the typeface chosen, one undo step each, and none for the one it has', async () => {
		const editor = shown();
		await trigger().click();
		await choice('Sans').click();
		expect(editor.world.session.undo.canUndo()).toBe(false);
		await choice('Serif').click();
		expect(editor.typeface).toBe('serif');
		await expect.element(choice('Serif')).toBeChecked();
		await choice('Hand-lettered').click();
		expect(editor.typeface).toBe('hand');
		editor.undo();
		await expect.element(choice('Serif')).toBeChecked();
		editor.undo();
		await expect.element(choice('Sans')).toBeChecked();
		editor.redo();
		expect(editor.typeface).toBe('serif');
	});

	it('derives the map in the typeface chosen: every name set in it', async () => {
		const editor = shown();
		await trigger().click();
		await choice('Serif').click();
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		for (const label of editor.scene?.labels ?? []) expect(label.face).toMatch(/^kiln-serif-/);
	});

	it('shows nothing on a new world’s sheet, and turns each part on or off as one undo step', async () => {
		const editor = shown();
		await trigger().click();
		for (const name of PARTS) await expect.element(part(name)).not.toBeChecked();
		await part('Scale bar').click();
		await part('Frame').click();
		// The menu stays open while parts are chosen, and keeps them in the sheet's own order.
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
		await trigger().click();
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
		await trigger().click();
		await part('Frame').click();
		expect(editor.view).toEqual({ centerX: 0, centerY: 0, magnification: 1 });
		editor.view = closer;
		await part('Frame').click();
		expect(editor.view).toEqual(closer);
	});

	it('asks for a subtitle before showing one, and shows and clears it as one undo step each', async () => {
		const editor = shown();
		await trigger().click();
		await subtitleRow().click();
		await part('Show subtitle').click();
		const field = page.getByRole('textbox', { name: 'Subtitle' });
		await expect.element(field).toBeVisible();
		expect(editor.sheet).toEqual([]);
		await field.fill('The Western Kingdoms');
		await page.getByRole('button', { name: 'Save' }).click();
		expect(editor.subtitle).toBe('The Western Kingdoms');
		expect(editor.sheet).toEqual(['subtitle']);
		editor.undo();
		expect(editor.subtitle).toBe('');
		expect(editor.sheet).toEqual([]);
	});

	it('is reached and worked from the keyboard, through its styles, typefaces and parts', async () => {
		const editor = shown();
		await userEvent.keyboard('{Tab}');
		await expect.element(trigger()).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect.element(choice('Atlas')).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}{ArrowDown}');
		await expect.element(choice('Parchment')).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		expect(editor.style).toBe(parchmentStyle);
		await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
		await expect.element(choice('Serif')).toHaveFocus();
		await userEvent.keyboard(' ');
		expect(editor.typeface).toBe('serif');
		await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
		await expect.element(part('North arrow')).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		expect(editor.sheet).toEqual(['north']);
		await userEvent.keyboard('{Escape}');
		await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
		await expect.element(trigger()).toHaveFocus();
	});

	// Regression: the subtitle had a toggle and an Edit subtitle row of its own, two rows for one part.
	it('shows and edits the subtitle from one row, its submenu opened from the keyboard', async () => {
		const editor = shown();
		await trigger().click();
		(subtitleRow().element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}');
		await expect.element(part('Show subtitle')).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}{Enter}');
		await expect.element(page.getByRole('textbox', { name: 'Subtitle' })).toBeVisible();
		expect(editor.sheet).toEqual([]);
		expect(page.getByRole('menuitem', { name: 'Edit subtitle...' }).elements()).toHaveLength(0);
	});

	it('lists the title with its subtitle, then the north arrow and scale bar, then the frame round them', async () => {
		shown();
		await trigger().click();
		const rows = page
			.getByRole('group', { name: 'Decorations' })
			.element()
			.querySelectorAll('[role="menuitemcheckbox"], [role="menuitem"]');
		expect([...rows].map((row) => row.textContent?.trim())).toEqual([
			'Title',
			'Subtitle',
			'North arrow',
			'Scale bar',
			'Frame',
		]);
	});

	it('marks the subtitle shown where the other decorations mark theirs', async () => {
		const editor = shown();
		editor.setSubtitle('The Western Kingdoms');
		editor.setSheet(['subtitle', 'title']);
		await trigger().click();
		await expect.element(subtitleRow()).toHaveAccessibleName('Subtitle, shown');
		const check = (row: Element) => row.querySelector('svg')?.getBoundingClientRect().right;
		expect(check(subtitleRow().element())).toBe(check(part('Title').element()));
	});

	it('names its typefaces and its decorations as groups', async () => {
		shown();
		await trigger().click();
		for (const name of ['Style', 'Typeface', 'Decorations'])
			await expect.element(page.getByRole('group', { name })).toBeVisible();
	});

	it('has no accessibility violations, open or shut', async () => {
		shown();
		await expect.element(trigger()).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await trigger().click();
		await choice('Parchment').click();
		await part('Title').click();
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		// The menu is portaled to the body, outside the test's landmarks, as it is outside the page's in the app.
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});
});
