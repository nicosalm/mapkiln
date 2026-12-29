// The app's own styles: where each card stands is CSS.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import LandingControlsPart from '../../testing/landing-controls-part.svelte';
import { immediateEngine } from '../../testing/test-world';
import { demoEditor } from './demo-editor.svelte';
import { DARK_CLASS, frame } from './test-frame';

/** The page's frame where it is smallest: beside the text on a window of 1,024 px. */
const SMALLEST = { widthPx: 576, heightPx: 360 };

const tool = (name: string) => page.getByRole('radio', { name, exact: true });
const button = (name: string) => page.getByRole('button', { name, exact: true });

function shown() {
	const editor = demoEditor(immediateEngine);
	editor.tool = 'land';
	const target = frame(SMALLEST.widthPx);
	target.style.cssText += `position: relative; height: ${SMALLEST.heightPx}px`;
	render(LandingControlsPart, { target, props: { editor } });
	return { editor, target };
}

describe('the controls over the landing page’s editor', () => {
	it('offer the tools for the land and for what is put on it, whichever is in hand', async () => {
		const { editor } = shown();
		const offered = () =>
			page
				.getByRole('group', { name: 'Tools' })
				.getByRole('radio')
				.elements()
				.map((control) => control.getAttribute('aria-label'));
		const all = ['Land', 'Water', 'Relief', 'Cover', 'Settlement', 'Route', 'Realm'];
		await expect.element(tool('Land')).toBeChecked();
		expect(offered()).toEqual(all);
		await tool('Realm').click();
		expect(editor.tool).toBe('polity');
		expect(offered()).toEqual(all);
	});

	// Regression: on a window of 1,024 px the tools ran out of the frame at its top.
	it('stand wholly inside the smallest frame, none over another', async () => {
		const { target } = shown();
		await expect.element(tool('Realm')).toBeVisible();
		const outer = target.getBoundingClientRect();
		const cards = [
			tool('Land').element().closest('.shadow-float'),
			page.getByRole('group', { name: 'Latitude' }).element().closest('.shadow-float'),
			button('Smaller brush').element().closest('.shadow-float'),
			button('Undo').element().closest('.shadow-float'),
			button('Zoom in').element().closest('.shadow-float'),
		].map((card) => {
			if (!card) throw new Error('A control has no card');
			return card.getBoundingClientRect();
		});
		cards.forEach((card, index) => {
			expect(card.top).toBeGreaterThanOrEqual(outer.top);
			expect(card.bottom).toBeLessThanOrEqual(outer.bottom);
			expect(card.left).toBeGreaterThanOrEqual(outer.left);
			expect(card.right).toBeLessThanOrEqual(outer.right);
			for (const other of cards.slice(index + 1)) {
				const apart =
					card.right <= other.left ||
					other.right <= card.left ||
					card.bottom <= other.top ||
					other.bottom <= card.top;
				expect(apart).toBe(true);
			}
		});
	});

	it('keep their places when a tool with no brush is taken up', async () => {
		const { editor } = shown();
		const undoAt = () => button('Undo').element().getBoundingClientRect().left;
		await expect.element(button('Larger brush')).toBeVisible();
		const before = undoAt();
		editor.tool = 'point';
		await expect.element(tool('Settlement')).toBeChecked();
		expect(document.querySelector('[data-slot="brush-size"]')).toHaveProperty('inert', true);
		expect(undoAt()).toBe(before);
	});

	it.each(['light', DARK_CLASS])('pass axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		shown();
		await expect.element(tool('Land')).toBeChecked();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
