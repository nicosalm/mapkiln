import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import { AREA_OPTION_KEYS } from './shortcuts';
import ToolOptions from './tool-options.svelte';
import { type ToolId, toolById } from './tools';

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
		await expect.element(option('Erase')).toBeVisible();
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
		await option('Erase').click();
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
		const labels = [...editor.content.relief.map((cls) => cls.label), 'Erase'];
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
		await expect.element(option(editor.content.relief[2]?.label ?? '')).toBeChecked();
	});

	it('has no accessibility violations', async () => {
		shown('relief');
		await expect.element(option('Mountains')).toBeVisible();
		const { violations } = await axe.run(document.body);
		expect(violations).toEqual([]);
	});
});

describe('tool options, for the Area tool', () => {
	const AREA = toolById('zone');
	const FIELD = Float64Array.from([0, 0, 200_000, 0, 200_000, 200_000, 0, 200_000]);

	/** The Area tool in hand, with an area painted, named and selected if asked for. */
	async function areas({ selected = false } = {}): Promise<Editor> {
		const editor = shown('zone');
		if (selected) {
			editor.stroke(AREA, [FIELD], 0);
			editor.commitName('Hyrule Field');
			await expect.poll(() => editor.selectedZone?.name).toBe('Hyrule Field');
		}
		return editor;
	}

	it('offers what a stroke does, New chosen, and the rest out of reach until an area is selected', async () => {
		await areas();
		await expect.element(page.getByRole('group', { name: 'What a stroke does' })).toBeVisible();
		await expect.element(option('New')).toBeChecked();
		for (const name of ['Extend', 'Erase']) {
			await expect.element(option(name)).toBeVisible();
			await expect.element(option(name)).not.toBeChecked();
			await expect.element(option(name)).toHaveAttribute('aria-disabled', 'true');
		}
		await expect.element(option('New')).not.toHaveAttribute('aria-disabled');
	});

	it('shows a hint for an option whose name needs one, and no tooltip for the others', async () => {
		const editor = shown('relief');
		const plateau = editor.content.relief.find(({ id }) => id === 'plateau');
		if (!plateau?.hint) throw new Error('the pack says what a plateau is');
		await option('Plateau').hover();
		await expect.element(page.getByText(plateau.hint).first()).toBeVisible();
		await option('Plateau').unhover();
		await option('Mountains').hover();
		await expect.element(page.getByRole('tooltip')).not.toBeInTheDocument();
		await option('Mountains').unhover();
		// Clear has a hint, and each route option takes its hint from the pack.
		expect(editor.toolOptions(toolById('relief')).at(-1)?.hint).toBeTruthy();
		const hints = editor.toolOptions(toolById('route')).map(({ hint }) => hint);
		expect(hints).toEqual(editor.content.routes.classes.map(({ hint }) => hint));
	});

	it('says why a choice cannot be made, to the keyboard and to the pointer alike, and does not make it', async () => {
		const editor = await areas();
		// The pointer rests where an earlier test left it, which may be on the bar: off it, so
		// that it holds no tooltip open.
		await option('New').unhover();
		// The keyboard reaches it: a choice it could not come to could not say why.
		await userEvent.keyboard('{Tab}');
		await expect.element(option('New')).toHaveFocus();
		await userEvent.keyboard('{ArrowRight}');
		await expect.element(option('Extend')).toHaveFocus();
		await expect.element(page.getByText(/Select an area first/).first()).toBeVisible();
		await userEvent.keyboard('{Enter}');
		expect(editor.zoneMode).toBe('new');
		await expect.element(option('New')).toBeChecked();
		// A press on it lands, as a person's would, and changes nothing.
		(option('Erase').element() as HTMLElement).click();
		expect(editor.zoneMode).toBe('new');
		await option('Erase').hover();
		await expect.element(page.getByText(/Select an area first/).first()).toBeVisible();
		await option('Erase').unhover();
	});

	it('lets a stroke add to the selected area or erase from it, by click and by number key’s choice', async () => {
		const editor = await areas({ selected: true });
		for (const name of ['Extend', 'Erase']) {
			await expect.element(option(name)).not.toHaveAttribute('aria-disabled');
		}
		await option('Extend').click();
		expect(editor.zoneMode).toBe('add');
		await expect.element(option('Extend')).toBeChecked();
		editor.chooseToolOption(AREA, 2);
		await expect.element(option('Erase')).toBeChecked();
		// With the area let go of, a stroke makes a new one again, and the bar says so.
		editor.select(undefined);
		await expect.element(option('New')).toBeChecked();
		await expect.element(option('Erase')).toHaveAttribute('aria-disabled', 'true');
	});

	it('says what each choice does, with its key', async () => {
		await areas({ selected: true });
		await option('Erase').hover();
		await expect.element(page.getByText(/Erase part of the selected area/).first()).toBeVisible();
		await option('Erase').unhover();
		for (const [index, name] of ['New', 'Extend', 'Erase'].entries()) {
			await expect
				.element(option(name))
				.toHaveAttribute('aria-keyshortcuts', AREA_OPTION_KEYS[index]);
		}
	});

	it('has no accessibility violations, with and without an area to work on', async () => {
		const editor = await areas();
		await expect.element(option('New')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		editor.stroke(AREA, [FIELD], 0);
		editor.commitName('Hyrule Field');
		await expect.element(option('Extend')).not.toHaveAttribute('aria-disabled');
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
