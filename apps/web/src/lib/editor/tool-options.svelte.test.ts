import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import { AREA_OPTION_KEYS } from './shortcuts';
import ToolOptions from './tool-options.svelte';
import type { ToolId } from './tools';

function shown(tool: ToolId): Editor {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.tool = tool;
	render(EditorPart, { component: ToolOptions, editor });
	return editor;
}

const option = (name: string) => page.getByRole('radio', { name });

describe('tool options', () => {
	it('offers the classes of the tool in hand and Clear, with the chosen one marked', async () => {
		const editor = shown('relief');
		await expect.element(page.getByRole('group', { name: 'Relief to paint' })).toBeVisible();
		for (const cls of editor.content.relief) await expect.element(option(cls.label)).toBeVisible();
		await expect.element(option('Clear')).toBeVisible();
		await expect.element(option('Mountains')).toBeChecked();
		await expect.element(option('Hills')).not.toBeChecked();
	});

	it('shows nothing for a tool with nothing to choose', async () => {
		shown('land');
		await expect.element(page.getByRole('group')).not.toBeInTheDocument();
	});

	it('chooses an option by click', async () => {
		const editor = shown('cover');
		await option('Woodland').click();
		expect(editor.areaClass.cover).toBe('woodland');
		await expect.element(option('Woodland')).toBeChecked();
		await option('Clear').click();
		expect(editor.areaClass.cover).toBeNull();
	});

	// Regression: pressing the chosen option again left the bar showing nothing chosen while
	// the class stayed in hand.
	it('keeps the chosen option marked when it is pressed again', async () => {
		const editor = shown('relief');
		await option('Mountains').click();
		expect(editor.areaClass.relief).toBe('mountains');
		await expect.element(option('Mountains')).toBeChecked();
	});

	it('shows each option’s number key in its corner, outside its name', async () => {
		const editor = shown('relief');
		const labels = [...editor.content.relief.map((cls) => cls.label), 'Clear'];
		for (const [index, label] of labels.entries()) {
			const control = option(label);
			const key = AREA_OPTION_KEYS[index];
			await expect.element(control).toHaveAccessibleName(label);
			await expect.element(control).toHaveAttribute('aria-keyshortcuts', key);
			const cue = control.element().querySelector('[data-slot="key-cue"]');
			expect(cue?.textContent?.trim()).toBe(key);
			expect(cue?.getAttribute('aria-hidden')).toBe('true');
		}
	});

	it('is reached and worked from the keyboard', async () => {
		const editor = shown('relief');
		await userEvent.keyboard('{Tab}');
		await expect.element(option('Mountains')).toHaveFocus();
		await userEvent.keyboard('{ArrowRight}');
		await expect.element(option('Hills')).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		expect(editor.areaClass.relief).toBe('hills');
	});

	it('follows the editor when the option is chosen elsewhere', async () => {
		const editor = shown('relief');
		editor.chooseAreaOption('relief', 2);
		await expect.element(option('Lowland')).toBeChecked();
	});

	it('has no accessibility violations', async () => {
		shown('relief');
		await expect.element(option('Mountains')).toBeVisible();
		const { violations } = await axe.run(document.body);
		expect(violations).toEqual([]);
	});
});
