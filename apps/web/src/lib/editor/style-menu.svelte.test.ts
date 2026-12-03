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
		await choice('Atlas').click();
		expect(editor.style.name).toBe('Atlas');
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

	it('is reached and worked from the keyboard', async () => {
		const editor = shown();
		await userEvent.keyboard('{Tab}');
		await expect.element(trigger()).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect.element(choice('Ink')).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}{ArrowDown}');
		await expect.element(choice('Parchment')).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		expect(editor.style).toBe(parchmentStyle);
		await userEvent.keyboard('{Escape}');
		await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
		await expect.element(trigger()).toHaveFocus();
	});

	it('has no accessibility violations, open or shut', async () => {
		shown();
		await expect.element(trigger()).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await trigger().click();
		await choice('Parchment').click();
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		// The menu is portaled to the body, outside the test's landmarks, as it is outside the page's in the app.
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});
});
