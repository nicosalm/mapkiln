// The app's own styles: axe judges the header as it is drawn.
import '../../../routes/layout.css';
import { SITE } from '@map/shared';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { keyboardBefore } from '../../testing/keyboard';
import PagePart from '../../testing/page-part.svelte';
import { DARK_CLASS } from '../landing/test-frame';
import { HERO_START_ID, SITE_NAV } from './site';
import SiteHeader from './site-header.svelte';

/** What ends the bar for someone not signed in: the theme. */
const LAST = 'Dark theme';

async function shown(props: Record<string, unknown> = {}) {
	const target = document.body.appendChild(document.createElement('div'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, { target, props: { component: SiteHeader, props } });
	return target;
}

/** The landing page's own Start drawing, on screen above the fold. */
function heroStart() {
	const button = document.body.appendChild(document.createElement('button'));
	button.id = HERO_START_ID;
	button.textContent = 'Start drawing';
	onTestFinished(() => {
		button.remove();
	});
	return button;
}

/** Wide enough that the bar shows its pages and Start drawing, which a phone leaves out. */
const DESKTOP = { widthPx: 1280, heightPx: 800 };
const PHONE = { widthPx: 375, heightPx: 700 };

/** What a control is called: its label, its picture's label (the wordmark), or its text. */
const nameOf = (element: Element | null) =>
	element?.getAttribute('aria-label') ||
	element?.querySelector('[aria-label]')?.getAttribute('aria-label') ||
	element?.textContent?.trim();

const banner = () => page.getByRole('banner');
/** Found while it is hidden too, its place kept: it is then out of reach, not gone. */
const headerStart = () =>
	banner().getByRole('button', { name: 'Start drawing', includeHidden: true });
const pages = () => banner().getByRole('navigation', { name: 'Main' }).getByRole('link');

describe('the bar over every page but the editor', () => {
	beforeEach(async () => {
		await page.viewport(DESKTOP.widthPx, DESKTOP.heightPx);
	});
	afterEach(() => document.documentElement.classList.remove(DARK_CLASS));

	it('leads home from the wordmark, with the theme at its end and no tagline', async () => {
		await shown();
		await expect
			.element(banner().getByRole('link', { name: SITE.name }))
			.toHaveAttribute('href', '/');
		await expect.element(banner().getByRole('button', { name: LAST })).toBeVisible();
		await expect.element(banner()).not.toHaveTextContent(SITE.tagline);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme, a page marked', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown({ current: '/gallery', start: true });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('links to the site’s pages, one’s own worlds first, and marks the one that is open', async () => {
		await shown({ current: '/gallery' });
		expect(
			pages()
				.elements()
				.map((link) => link.textContent?.trim()),
		).toEqual(SITE_NAV.map((link) => link.label));
		await expect
			.element(banner().getByRole('link', { name: 'Your worlds' }))
			.toHaveAttribute('href', '/worlds');
		const marked = pages()
			.elements()
			.filter((link) => link.getAttribute('aria-current') === 'page');
		expect(marked.map((link) => link.textContent?.trim())).toEqual(['Worlds gallery']);
	});

	it('sets everything in it at one size, a page’s link as a button', async () => {
		await shown({ start: true });
		const sizes = [...pages().elements(), headerStart().element()].map(
			(control) => getComputedStyle(control).fontSize,
		);
		expect(new Set(sizes).size).toBe(1);
		const [first, second, third] = pages()
			.elements()
			.map((link) => link.getBoundingClientRect());
		expect(Math.round((second?.left ?? 0) - (first?.right ?? 0))).toBe(
			Math.round((third?.left ?? 0) - (second?.right ?? 0)),
		);
	});

	it('offers Start drawing only where the page says to', async () => {
		await shown();
		await expect.element(banner().getByRole('button', { name: LAST })).toBeVisible();
		expect(headerStart().elements()).toHaveLength(0);
	});

	it('takes the keyboard home first, then through the pages and Start drawing to the theme', async () => {
		await keyboardBefore(await shown({ start: true }));
		const reached: (string | undefined)[] = [];
		for (let i = 0; i < SITE_NAV.length + 3; i++) {
			await userEvent.tab();
			reached.push(nameOf(document.activeElement));
		}
		expect(reached).toEqual([
			SITE.name,
			...SITE_NAV.map((link) => link.label),
			'Start drawing',
			LAST,
		]);
	});

	it('gives a phone its pages in a menu, and no Start drawing', async () => {
		await page.viewport(PHONE.widthPx, PHONE.heightPx);
		await shown({ current: '/worlds', start: true });
		await expect.poll(() => pages().elements()).toEqual([]);
		expect(banner().getByRole('button', { name: 'Start drawing' }).elements()).toEqual([]);
		await banner().getByRole('button', { name: 'Menu' }).click();
		const items = page.getByRole('menuitem');
		await expect.element(items.first()).toBeVisible();
		expect(items.elements().map((item) => item.textContent?.trim())).toEqual(
			SITE_NAV.map((link) => link.label),
		);
		await expect
			.element(page.getByRole('menuitem', { name: 'Worlds gallery' }))
			.toHaveAttribute('href', '/gallery');
		const bar = banner().element().getBoundingClientRect();
		expect(bar.right).toBeLessThanOrEqual(PHONE.widthPx);
		expect(banner().element().scrollWidth).toBeLessThanOrEqual(PHONE.widthPx);
	});

	it('keeps its Start drawing hidden and out of reach in its own place while the page’s own is on screen, and shows it at once when that has gone', async () => {
		const hero = heroStart();
		await shown({ start: true });
		await expect.poll(() => headerStart().element().closest('[inert]')).not.toBeNull();
		const kept = headerStart().element().getBoundingClientRect();
		expect(getComputedStyle(headerStart().element()).visibility).toBe('hidden');
		hero.style.cssText = 'position: fixed; top: -1000px';
		await expect.poll(() => headerStart().element().closest('[inert]')).toBeNull();
		expect(getComputedStyle(headerStart().element()).visibility).toBe('visible');
		// Shown where its place was kept, with no transition: nothing in the bar moves.
		expect(headerStart().element().getBoundingClientRect().left).toBe(kept.left);
		expect(
			getComputedStyle(headerStart().element().parentElement ?? document.body).transitionDuration,
		).toBe('0s');
	});

	it('looks for the page’s own Start drawing again on each page it is shown over', async () => {
		const target = document.body.appendChild(document.createElement('div'));
		onTestFinished(() => {
			target.remove();
		});
		const header = await render(PagePart, {
			target,
			props: { component: SiteHeader, props: { current: '/pricing', start: true } },
		});
		await expect.poll(() => headerStart().element().closest('[inert]')).toBeNull();
		heroStart();
		await header.rerender({ component: SiteHeader, props: { current: '/', start: true } });
		await expect.poll(() => headerStart().element().closest('[inert]')).not.toBeNull();
	});
});
