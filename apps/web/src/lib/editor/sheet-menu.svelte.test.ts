import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import SheetMenu from './sheet-menu.svelte';

function shown(): Editor {
	const editor = new Editor(testWorld(), immediateEngine);
	render(EditorPart, { component: SheetMenu, editor });
	return editor;
}

const trigger = () => page.getByRole('button', { name: 'Decorations' });
const part = (name: string) => page.getByRole('menuitemcheckbox', { name, exact: true });

describe('decorations menu', () => {
	it('shows nothing on a new world’s sheet, and turns each part on or off as one undo step', async () => {
		const editor = shown();
		await trigger().click();
		for (const name of ['Frame', 'Title', 'North arrow', 'Scale bar'])
			await expect.element(part(name)).not.toBeChecked();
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

	it('is reached and worked from the keyboard', async () => {
		const editor = shown();
		await userEvent.keyboard('{Tab}');
		await expect.element(trigger()).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect.element(part('Frame')).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}{ArrowDown}');
		await expect.element(part('North arrow')).toHaveFocus();
		await userEvent.keyboard(' ');
		expect(editor.sheet).toEqual(['north']);
		await userEvent.keyboard('{ArrowUp}{Enter}');
		expect(editor.sheet).toEqual(['title', 'north']);
		await userEvent.keyboard('{Escape}');
		await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
		await expect.element(trigger()).toHaveFocus();
	});

	it('has no accessibility violations, open or shut', async () => {
		shown();
		await expect.element(trigger()).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await trigger().click();
		await part('Title').click();
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		// The menu is portaled to the body, outside the test's landmarks, as it is outside the page's in the app.
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});
});
