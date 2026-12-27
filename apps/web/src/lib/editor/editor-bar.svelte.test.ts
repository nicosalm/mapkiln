// The app's own styles: axe judges contrast as the bar is drawn.
import '../../routes/layout.css';
import { SITE } from '@map/shared';
import axe from 'axe-core';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import PagePart from '../testing/page-part.svelte';
import EditorBar from './editor-bar.svelte';

const actions = createRawSnippet(() => ({
	render: () => '<button type="button">Share</button>',
}));
const middle = createRawSnippet(() => ({
	render: () => '<div data-middle style="width: 260px; height: 32px"></div>',
}));
const heading = (name: string) =>
	createRawSnippet(() => ({
		render: () => `<h1 class="min-w-0 truncate px-1.5 text-sm font-semibold">${name}</h1>`,
	}));
const UP = { href: '/worlds', label: 'Your worlds' };
/** Wide enough that the level above is written out beside the kiln. */
const WIDE_PX = 1280;
/** A width at which the bar's sides are too wide for the middle to stand between them. */
const TIGHT_PX = 520;
const PHONE_PX = 390;
/** The most that may stand empty between the name and the buttons on a phone. */
const PHONE_GAP_MAX_PX = 16;

async function shown(props: Record<string, unknown>, widthPx = WIDE_PX) {
	await page.viewport(widthPx, 600);
	await render(PagePart, { target: frame(widthPx), props: { component: EditorBar, props } });
}

describe('the bar over the editor', () => {
	it('names the world after the level above it, written out beside the kiln, and holds what acts on the world', async () => {
		await shown({ heading: heading('Holt'), up: UP, actions });
		await expect.element(page.getByRole('heading', { name: 'Holt', level: 1 })).toBeVisible();
		const up = page.getByRole('link', { name: 'Your worlds' });
		await expect.element(up).toHaveAttribute('href', '/worlds');
		await expect.element(up).toHaveTextContent('Your worlds');
		await expect.element(page.getByRole('button', { name: 'Share' })).toBeVisible();
	});

	it('leads home by the wordmark from a world with nothing above it but the site', async () => {
		await shown({ heading: heading('Holt') });
		await expect.element(page.getByRole('link', { name: SITE.name })).toHaveAttribute('href', '/');
	});

	it('says only where it leads while the world has no name yet', async () => {
		await shown({ up: UP });
		await expect.element(page.getByRole('link', { name: 'Your worlds' })).toBeVisible();
		expect(page.getByRole('heading').elements()).toEqual([]);
		expect(document.querySelector('header')?.textContent).not.toContain('/');
	});

	it('never lays one part over another, however narrow: the world’s name gives way first', async () => {
		await shown(
			{ heading: heading('A world with a very long name indeed'), up: UP, center: middle, actions },
			TIGHT_PX,
		);
		const box = (element: Element | null) => element?.getBoundingClientRect() as DOMRect;
		const name = box(page.getByRole('heading', { level: 1 }).element());
		const center = box(document.querySelector('[data-middle]'));
		const action = box(page.getByRole('button', { name: 'Share' }).element());
		expect(name.right).toBeLessThanOrEqual(center.left);
		expect(center.right).toBeLessThanOrEqual(action.left);
		expect(action.right).toBeLessThanOrEqual(TIGHT_PX);
	});

	// Regression: each side took half the bar, so a name was cut short beside an empty gap.
	it('gives a long name all the room the buttons leave on a phone', async () => {
		await shown(
			{ heading: heading('A world with a very long name indeed'), up: UP, actions },
			PHONE_PX,
		);
		const name = page.getByRole('heading', { level: 1 }).element().getBoundingClientRect();
		const action = page.getByRole('button', { name: 'Share' }).element().getBoundingClientRect();
		expect(action.left - name.right).toBeGreaterThanOrEqual(0);
		expect(action.left - name.right).toBeLessThanOrEqual(PHONE_GAP_MAX_PX);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown({ heading: heading('Holt'), up: UP });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
