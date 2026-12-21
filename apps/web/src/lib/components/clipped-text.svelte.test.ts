// The app's own styles: axe judges the reveal as it is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import type { ComponentProps } from 'svelte';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import ClippedName from '../testing/clipped-name.svelte';

const LONG = 'Ada Lovelace-Byron of the Northern Isles';
/** Narrow enough to cut the long name, wide enough for a short one. */
const WIDTH_PX = 120;
/** Longer than any frame the reveal could take to appear. */
const SETTLE_MS = 300;
/** Far enough down the list to move the text. */
const SCROLL_PX = 40;

async function shown(text: string, extra: Partial<ComponentProps<typeof ClippedName>> = {}) {
	const target = document.body.appendChild(document.createElement('main'));
	const { unmount, rerender } = await render(ClippedName, {
		target,
		props: { text, widthPx: WIDTH_PX, ...extra },
	});
	onTestFinished(async () => {
		await unmount();
		target.remove();
	});
	shownAgain = rerender;
	return extra.inButton ? page.getByRole('button') : page.getByRole('link');
}

let shownAgain:
	| ((props: Partial<ComponentProps<typeof ClippedName>>) => Promise<void> | void)
	| undefined;

const reveal = () => document.querySelector<HTMLElement>('[data-slot="reveal"]');

describe('a text its box may cut short', () => {
	it('shows the whole text beside the pointer where it is cut off, and passes axe', async () => {
		const link = await shown(LONG);
		await link.hover();
		await expect.poll(() => reveal()?.textContent?.trim()).toBe(LONG);
		expect(reveal()?.getAttribute('aria-hidden')).toBe('true');
		expect(
			(await axe.run(document.body, { rules: { region: { enabled: false } } })).violations,
		).toEqual([]);
		await link.unhover();
		await expect.poll(() => reveal()).toBeNull();
	});

	it('shows it at the text when the keyboard comes to it, and takes it away as the keyboard leaves', async () => {
		const link = await shown(LONG);
		(link.element() as HTMLElement).focus();
		await expect.poll(() => reveal()?.textContent?.trim()).toBe(LONG);
		await userEvent.tab();
		await expect.poll(() => reveal()).toBeNull();
	});

	// Regression: a letter that hangs below the line, as p does, made every short name read as cut off.
	it('shows nothing where the text fits, letters below its line and all', async () => {
		const link = await shown('Mapmaker');
		await link.hover();
		await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
		expect(reveal()).toBeNull();
		await link.unhover();
	});

	// WCAG 2.2 1.4.13: what appears on hover or focus can be put away without moving either.
	it('goes on Escape', async () => {
		const link = await shown(LONG);
		(link.element() as HTMLElement).focus();
		await expect.poll(() => reveal()).not.toBeNull();
		await userEvent.keyboard('{Escape}');
		await expect.poll(() => reveal()).toBeNull();
	});

	// Regression: a name inside a row's button never showed whole to the keyboard, its span taking no focus.
	it('shows a text inside a control when the keyboard comes to the control, the first cut of two alone', async () => {
		const button = await shown(LONG, { inButton: true, note: 'Village of the long name' });
		(button.element() as HTMLElement).focus();
		await expect.poll(() => reveal()?.textContent?.trim()).toBe(LONG);
		expect(document.querySelectorAll('[data-slot="reveal"]')).toHaveLength(1);
	});

	// Regression: scrolling a panel left the reveal standing where its text had been.
	it('goes as the list it is in scrolls', async () => {
		const button = await shown(LONG, { inButton: true });
		(button.element() as HTMLElement).focus();
		await expect.poll(() => reveal()).not.toBeNull();
		const scroller = page.getByTestId('scroller').element() as HTMLElement;
		scroller.scrollTop = SCROLL_PX;
		scroller.dispatchEvent(new Event('scroll'));
		await expect.poll(() => reveal()).toBeNull();
	});

	// Regression: a name that fits but lies under a row's actions showed nothing of its hidden end.
	it('shows a text that fits where something laid over it hides part of it', async () => {
		const link = await shown('Mapmaker', { cut: () => true });
		await link.hover();
		await expect.poll(() => reveal()?.textContent?.trim()).toBe('Mapmaker');
	});

	// Regression: a row removed while the keyboard was on it lost its focus as it was taken down,
	// and the reveal's state was set then, which Svelte forbids: it threw.
	it('lets its control go while the keyboard is on it, its reveal showing or not', async () => {
		const button = await shown(LONG, { inButton: true });
		(button.element() as HTMLElement).focus();
		await expect.poll(() => reveal()).not.toBeNull();
		await shownAgain?.({ text: LONG, widthPx: WIDTH_PX, inButton: true, present: false });
		await expect.poll(() => reveal()).toBeNull();
		expect(document.querySelector('button')).toBeNull();
	});
});
