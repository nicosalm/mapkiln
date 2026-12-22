// The app's own styles: what parts the bar's groups is CSS.
import '../../routes/layout.css';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import EditorToolbar from './editor-toolbar.svelte';
import { SHORTCUTS } from './shortcuts';
import { STAGES } from './stages';
import { type ToolId, toolById, toolLabel, toolsOf } from './tools';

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
/** The tooltip that is open, if one is. */
const tooltip = () => document.querySelector<HTMLElement>('[data-slot="tooltip-content"]');
const DARK_CLASS = 'dark';
/** A length in whole lines is within this share of a line of a whole number of them. */
const WHOLE_LINES_WITHIN = 0.05;
/** Two edges meant to line up are within this of each other, on screen. */
const EDGE_WITHIN_PX = 1;
/** Just inside the page's corner: far from the tools, which stand halfway down its side. */
const PAGE_CORNER = { x: 1, y: 1 };

describe('editor toolbar', () => {
	it('shows the tools of the stage in use, and those at hand in every stage', async () => {
		const editor = shown();
		expect(labels()).toEqual(['Land', 'Water', 'Relief', 'Cover', 'Peak', 'Pan', 'Measure']);
		editor.stage = 'places';
		await expect.element(toolButton('Select')).toBeChecked();
		// The tools a pack names are called what the pack calls them.
		expect(labels()).toEqual(['Select', 'Area', 'Realm', 'Settlement', 'Route', 'Pan', 'Measure']);
		// Pointing takes no brush: there is nothing to size until areas are painted.
		await expect.element(button('Larger brush')).not.toBeInTheDocument();
		editor.tool = 'zone';
		await expect.element(toolButton('Area')).toBeChecked();
		await expect.element(button('Larger brush')).toBeInTheDocument();
		// A tool of the other stage, taken up by its key, brings its stage back with it.
		editor.tool = 'cover';
		await expect.element(toolButton('Cover')).toBeChecked();
		expect(labels()).toEqual(['Land', 'Water', 'Relief', 'Cover', 'Peak', 'Pan', 'Measure']);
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
	// between the tools and what takes a change back.
	it('parts the tools from what takes a change back with a rule across the bar', async () => {
		shown('land');
		await expect.element(button('Undo')).toBeInTheDocument();
		const rules = Array.from(document.querySelectorAll('[data-slot="separator"]'), (rule) =>
			rule.getBoundingClientRect(),
		);
		expect(rules).toHaveLength(1);
		for (const rule of rules) {
			expect(rule.height).toBe(1);
			expect(rule.width).toBeGreaterThan(0);
		}
	});

	// Regression: the bar stood halfway down the canvas and grew by the brush's size, so taking
	// up a tool with no brush moved every tool, and the pointer came to lie on another.
	it('keeps every tool where it is when the tool in hand changes', async () => {
		const editor = shown('land');
		const topOf = (name: string) => toolButton(name).element().getBoundingClientRect().top;
		await expect.element(button('Larger brush')).toBeVisible();
		const tops = {
			land: topOf('Land'),
			measure: topOf('Measure'),
			undo: button('Undo').element().getBoundingClientRect().top,
		};
		for (const tool of ['peak', 'pan', 'relief'] as const) {
			editor.tool = tool;
			await expect.element(toolButton(toolLabel(toolById(tool), editor.content))).toBeChecked();
			expect(topOf('Land')).toBe(tops.land);
			expect(topOf('Measure')).toBe(tops.measure);
			expect(button('Undo').element().getBoundingClientRect().top).toBe(tops.undo);
		}
		// The brush's size keeps its room under the tools while there is no brush to size.
		editor.tool = 'peak';
		await expect.element(toolButton('Peak')).toBeChecked();
		const size = document.querySelector('[data-slot="brush-size"]');
		expect(size).toHaveProperty('inert', true);
		expect(size?.getBoundingClientRect().height).toBeGreaterThan(0);
	});

	describe('a key a tool’s hint names', () => {
		/**
		 * Takes the pointer to the page's corner, off the tools and off the tooltip, which
		 * closes it. The bar lies over the page and gives it no size, and a page of no size
		 * takes no pointer: it is given one for the move.
		 */
		async function away(): Promise<void> {
			document.body.style.minHeight = '100vh';
			await userEvent.hover(document.body, { position: PAGE_CORNER });
			document.body.style.minHeight = '';
			await expect.poll(tooltip).toBeNull();
		}

		afterEach(async () => {
			vi.restoreAllMocks();
			document.documentElement.classList.remove(DARK_CLASS);
			await away();
		});

		/** The bar in the Places stage, where the tools are whose hints name keys. */
		function places(): void {
			shown().stage = 'places';
		}

		/** A tool's hint, as its tooltip shows it once it has opened in full. */
		async function hintOf(name: string): Promise<HTMLElement> {
			await toolButton(name).hover();
			await expect.poll(() => tooltip()?.querySelector('p')).toBeTruthy();
			// It opens by growing: nothing in it has its size until that is over.
			await expect.poll(() => tooltip()?.getAnimations().length).toBe(0);
			const hint = tooltip()?.querySelector('p');
			if (!hint) throw new Error(`No hint for ${name}`);
			return hint;
		}
		const capsIn = (part: Element | null) =>
			Array.from(part?.querySelectorAll('kbd') ?? [], (cap) => cap.textContent?.trim());

		it.each([
			['an Apple keyboard', 'MacIntel', 'Option'],
			['a Windows keyboard', 'Win32', 'Alt'],
			['a Linux keyboard', 'Linux x86_64', 'Alt'],
		])('is shown as a key cap, called what %s calls it', async (_, platform, called) => {
			vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
			places();
			const hint = await hintOf('Settlement');
			// The tool's own key heads the tooltip; the key its hint names stands in the sentence.
			expect(capsIn(tooltip())).toEqual(['S', called]);
			expect(capsIn(hint)).toEqual([called]);
			expect(hint.textContent).toContain(`hold ${called} to place it exactly.`);
			expect(hint.textContent).not.toMatch(/[{}]/);
		});

		it('is a cap in every tool’s hint that names one', async () => {
			places();
			expect(capsIn(await hintOf('Pan'))).toEqual(['Space']);
			await away();
			expect(capsIn(await hintOf('Measure'))).toEqual(['Shift']);
			await away();
			expect(capsIn(await hintOf('Select'))).toEqual([]);
		});

		it('reads under the tool’s name and key, across the tooltip’s whole width', async () => {
			places();
			const words = (await hintOf('Settlement')).getBoundingClientRect();
			const open = tooltip();
			const name = open?.querySelector('[data-slot="tool-name"]')?.getBoundingClientRect();
			if (!open || !name) throw new Error('No tooltip');
			const box = open.getBoundingClientRect();
			expect(name.bottom).toBeLessThanOrEqual(words.top);
			expect(Math.abs(name.left - words.left)).toBeLessThan(EDGE_WITHIN_PX);
			// The words stand as far from the tooltip's one side as from its other.
			const inset = { left: words.left - box.left, right: box.right - words.right };
			expect(inset.left).toBeGreaterThan(0);
			expect(Math.abs(inset.left - inset.right)).toBeLessThan(EDGE_WITHIN_PX);
		});

		it('stands in its line without parting it from the lines beside it', async () => {
			places();
			const hint = await hintOf('Settlement');
			const lineHeight = Number.parseFloat(getComputedStyle(hint).lineHeight);
			const [cap] = hint.querySelectorAll('kbd');
			expect(cap?.getBoundingClientRect().height).toBeLessThanOrEqual(lineHeight);
			const lines = hint.getBoundingClientRect().height / lineHeight;
			expect(lines).toBeGreaterThan(1);
			expect(Math.abs(lines - Math.round(lines))).toBeLessThan(WHOLE_LINES_WITHIN);
		});

		it.each(['light', DARK_CLASS])('reads against the tooltip, in the %s theme', async (theme) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			places();
			await hintOf('Settlement');
			const open = tooltip();
			if (!open) throw new Error('No tooltip');
			const { violations } = await axe.run(open, { runOnly: ['color-contrast'] });
			expect(violations).toEqual([]);
		});
	});

	// Regression: the Tab key stopped at the tool the bar first showed, chosen or not, and at none
	// once that tool was no longer shown: in Places no tool could be reached by it.
	it('gives the Tab key to the tool in hand, in every stage and whatever chose it', async () => {
		const editor = shown();
		const stops = () =>
			page
				.getByRole('radio')
				.elements()
				.filter((control) => (control as HTMLElement).tabIndex === 0)
				.map((control) => control.getAttribute('aria-label'));
		await expect.poll(stops).toEqual(['Land']);
		editor.tool = 'relief';
		await expect.poll(stops).toEqual(['Relief']);
		editor.stage = 'places';
		await expect.poll(stops).toEqual(['Select']);
		editor.tool = 'route';
		await expect.poll(stops).toEqual(['Route']);
	});

	// Regression: each control under the tools was two stops of the Tab key, the first a wrapper
	// with no name, there so that a control that could not be pressed still showed why.
	it('is one named stop of the Tab key for each control, whether or not it can be pressed', async () => {
		shown();
		await expect.element(button('Undo')).toBeVisible();
		const stops = [...document.querySelectorAll<HTMLElement>('button, [tabindex]')]
			.filter((control) => control.tabIndex === 0)
			.map((control) => control.getAttribute('aria-label'));
		expect(stops).toEqual(['Land', 'Undo', 'Redo', 'Larger brush', 'Smaller brush']);
		// Nothing is done yet: Undo cannot be pressed, takes the keyboard all the same, and says why.
		await expect.element(button('Undo')).toHaveAttribute('aria-disabled', 'true');
		button('Undo').element().focus();
		await expect.poll(() => tooltip()?.textContent).toContain('Nothing to undo');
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
