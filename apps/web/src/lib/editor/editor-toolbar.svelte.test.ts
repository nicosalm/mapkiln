// The app's own styles: what parts the bar's groups is CSS.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import EditorToolbar from './editor-toolbar.svelte';
import { SHORTCUTS } from './shortcuts';
import { STAGES } from './stages';
import { type ToolId, toolLabel, toolsOf } from './tools';

function shown(tool: ToolId = 'land'): Editor {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.tool = tool;
	render(EditorPart, { component: EditorToolbar, editor });
	return editor;
}

/** The tools the bar shows, as they are named, from the top. */
const labels = () =>
	page
		.getByRole('radio')
		.elements()
		.map((control) => control.getAttribute('aria-label'));
const toolButton = (name: string) => page.getByRole('radio', { name, exact: true });
const button = (name: string) => page.getByRole('button', { name, exact: true });
/** The key cue a control shows, or nothing. */
const cueOf = (control: Element) =>
	control.querySelector('[data-slot="key-cue"]')?.textContent?.trim();

describe('editor toolbar', () => {
	it('shows the tools of the stage in use, and those at hand in every stage', async () => {
		const editor = shown();
		expect(labels()).toEqual(['Land', 'Water', 'Relief', 'Cover', 'Pan', 'Measure']);
		editor.stage = 'places';
		await expect.element(toolButton('Select')).toBeChecked();
		// The tools a pack names are called what the pack calls them.
		expect(labels()).toEqual(['Select', 'Area', 'Realm', 'Pan', 'Measure']);
		// Pointing takes no brush: there is nothing to size until areas are painted.
		await expect.element(button('Larger brush')).not.toBeInTheDocument();
		editor.tool = 'zone';
		await expect.element(toolButton('Area')).toBeChecked();
		await expect.element(button('Larger brush')).toBeInTheDocument();
		// A tool of the other stage, taken up by its key, brings its stage back with it.
		editor.tool = 'cover';
		await expect.element(toolButton('Cover')).toBeChecked();
		expect(labels()).toEqual(['Land', 'Water', 'Relief', 'Cover', 'Pan', 'Measure']);
	});

	it('shows each tool’s key in its corner, and names it for assistive technology', async () => {
		const editor = shown();
		for (const { id: stage } of STAGES) {
			editor.stage = stage;
			for (const tool of toolsOf(stage, editor.content)) {
				const control = toolButton(toolLabel(tool, editor.content));
				await expect.element(control).toBeVisible();
				const key = tool.shortcut.toUpperCase();
				expect(cueOf(control.element())).toBe(key);
				await expect.element(control).toHaveAttribute('aria-keyshortcuts', key);
			}
		}
	});

	it('keeps the cue out of a tool’s name: it is called what it was', async () => {
		shown();
		for (const tool of toolsOf('terrain')) {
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

	it('shows only what looks where the world is only viewed: no brush, and nothing to take back', async () => {
		const editor = shown();
		editor.stage = 'view';
		await expect.element(toolButton('Select')).toBeChecked();
		expect(labels()).toEqual(['Select', 'Pan', 'Measure']);
		for (const name of ['Undo', 'Redo', 'Larger brush', 'Smaller brush']) {
			await expect.element(button(name)).not.toBeInTheDocument();
		}
		expect((await axe.run(document.body)).violations).toEqual([]);
		// A brush's key takes up nothing there; the stages that change the world have it all again.
		editor.tool = 'relief';
		await expect.element(toolButton('Select')).toBeChecked();
		editor.stage = 'terrain';
		await expect.element(button('Undo')).toBeInTheDocument();
		await expect.element(button('Redo')).toBeInTheDocument();
	});

	// Regression: the styles that give a rule its size never applied, so nothing showed
	// between the tools, the brush's size and what takes a change back.
	it('parts its groups with a rule across the bar', async () => {
		shown('land');
		await expect.element(button('Undo')).toBeInTheDocument();
		const rules = Array.from(document.querySelectorAll('[data-slot="separator"]'), (rule) =>
			rule.getBoundingClientRect(),
		);
		expect(rules).toHaveLength(2);
		for (const rule of rules) {
			expect(rule.height).toBe(1);
			expect(rule.width).toBeGreaterThan(0);
		}
	});

	it('chooses a tool by click, marking it', async () => {
		const editor = shown();
		await toolButton('Relief').click();
		expect(editor.tool).toBe('relief');
		await expect.element(toolButton('Relief')).toBeChecked();
	});

	it('has no accessibility violations, with a tool chosen and cues showing', async () => {
		const editor = shown('relief');
		await expect.element(toolButton('Relief')).toBeChecked();
		expect((await axe.run(document.body)).violations).toEqual([]);
		editor.stage = 'places';
		await expect.element(toolButton('Select')).toBeChecked();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
