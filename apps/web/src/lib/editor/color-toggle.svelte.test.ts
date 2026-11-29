import { COLOR_STYLE, DEFAULT_STYLE } from '@map/packs';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import ColorToggle from './color-toggle.svelte';
import { Editor } from './editor.svelte';

function shown(): Editor {
	const editor = new Editor(testWorld(), immediateEngine);
	render(EditorPart, { component: ColorToggle, editor });
	return editor;
}

const toggle = () => page.getByRole('button', { name: 'Color' });

describe('color toggle', () => {
	it('is off for a new world, and says so', async () => {
		const editor = shown();
		expect(editor.style).toBe(DEFAULT_STYLE);
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'false');
	});

	it('draws the world in color on a click, and without on the next', async () => {
		const editor = shown();
		await toggle().click();
		expect(editor.style).toBe(COLOR_STYLE);
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'true');
		await toggle().click();
		expect(editor.style).toBe(DEFAULT_STYLE);
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'false');
	});

	it('is reached and worked from the keyboard', async () => {
		const editor = shown();
		await userEvent.keyboard('{Tab}');
		await expect.element(toggle()).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		expect(editor.colorShown).toBe(true);
		await userEvent.keyboard(' ');
		expect(editor.colorShown).toBe(false);
	});

	it('follows the world when its color is undone', async () => {
		const editor = shown();
		await toggle().click();
		editor.undo();
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'false');
		editor.redo();
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'true');
	});

	it('has no accessibility violations, on or off', async () => {
		shown();
		await expect.element(toggle()).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await toggle().click();
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'true');
		// Off the toggle again: a pointer left on it holds its tooltip open.
		await userEvent.unhover(toggle().element());
		await expect.poll(() => document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
