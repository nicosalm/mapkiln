import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import EditorToolbar from './editor-toolbar.svelte';
import { SHORTCUTS } from './shortcuts';
import { TOOLS, type ToolId } from './tools';

function shown(tool: ToolId = 'land'): Editor {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.tool = tool;
	render(EditorPart, { component: EditorToolbar, editor });
	return editor;
}

const toolButton = (name: string) => page.getByRole('radio', { name, exact: true });
const button = (name: string) => page.getByRole('button', { name, exact: true });
/** The key cue a control shows, or nothing. */
const cueOf = (control: Element) =>
	control.querySelector('[data-slot="key-cue"]')?.textContent?.trim();

describe('editor toolbar', () => {
	it('shows each tool’s key in its corner, and names it for assistive technology', async () => {
		shown();
		for (const tool of TOOLS) {
			const control = toolButton(tool.label);
			await expect.element(control).toBeVisible();
			const key = tool.shortcut.toUpperCase();
			expect(cueOf(control.element())).toBe(key);
			await expect.element(control).toHaveAttribute('aria-keyshortcuts', key);
		}
	});

	it('keeps the cue out of a tool’s name: it is called what it was', async () => {
		shown();
		for (const tool of TOOLS) {
			await expect.element(toolButton(tool.label)).toHaveAccessibleName(tool.label);
		}
		const cue = page.getByText('B', { exact: true });
		await expect.element(cue).toHaveAttribute('aria-hidden', 'true');
	});

	it('shows the brush keys on the brush buttons, and no cue where a shortcut takes modifiers', async () => {
		shown('land');
		expect(cueOf(button('Larger brush').element())).toBe(SHORTCUTS.brushLarger);
		expect(cueOf(button('Smaller brush').element())).toBe(SHORTCUTS.brushSmaller);
		await expect
			.element(button('Larger brush'))
			.toHaveAttribute('aria-keyshortcuts', SHORTCUTS.brushLarger);
		for (const name of ['Undo', 'Redo']) {
			expect(cueOf(button(name).element())).toBeUndefined();
			await expect.element(button(name)).not.toHaveAttribute('aria-keyshortcuts');
		}
	});

	it('chooses a tool by click, marking it', async () => {
		const editor = shown();
		await toolButton('Relief').click();
		expect(editor.tool).toBe('relief');
		await expect.element(toolButton('Relief')).toBeChecked();
	});

	it('has no accessibility violations, with a tool chosen and cues showing', async () => {
		shown('relief');
		await expect.element(toolButton('Relief')).toBeChecked();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
