// The app's own styles: axe judges the header as it is drawn.
import '../../../routes/layout.css';
import { SITE } from '@map/shared';
import axe from 'axe-core';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { MOCK_ACCOUNT } from '../../account/mock-account';
import { keyboardBefore } from '../../testing/keyboard';
import PagePart from '../../testing/page-part.svelte';
import { HERO_START_ID, SITE_NAV } from './site';

/** What ends the bar: the account menu while the mock account is signed in, else the theme. */
const LAST = MOCK_ACCOUNT ? 'Account' : 'Dark theme';

import SiteHeader from './site-header.svelte';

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

/** Wide enough that the header shows its links and Start drawing, which a phone leaves out. */
const DESKTOP = { widthPx: 1280, heightPx: 800 };

/** What a control is called: its label, its picture's label (the wordmark), or its text. */
const nameOf = (element: Element | null) =>
	element?.getAttribute('aria-label') ||
	element?.querySelector('[aria-label]')?.getAttribute('aria-label') ||
	element?.textContent?.trim();

const headerStart = () => banner().getByRole('button', { name: 'Start drawing' });

const banner = () => page.getByRole('banner');

describe('site header', () => {
	beforeEach(async () => {
		await page.viewport(DESKTOP.widthPx, DESKTOP.heightPx);
	});

	it('leads home from the wordmark, with the theme at its end and no tagline', async () => {
		await shown();
		await expect
			.element(banner().getByRole('link', { name: SITE.name }))
			.toHaveAttribute('href', '/');
		await expect.element(banner().getByRole('button', { name: LAST })).toBeVisible();
		await expect.element(banner()).not.toHaveTextContent(SITE.tagline);
	});

	it('passes axe', async () => {
		await shown();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('links to the site’s pages, and to your worlds only once this browser holds one', async () => {
		await shown();
		const names = () =>
			banner()
				.getByRole('navigation', { name: 'Main' })
				.getByRole('link')
				.elements()
				.map((link) => link.textContent?.trim());
		expect(names()).toEqual(SITE_NAV.map((link) => link.label));
		document.body.replaceChildren();
		await shown({ worlds: true });
		expect(names()).toEqual([...SITE_NAV.map((link) => link.label), 'Your worlds']);
	});

	it('takes the keyboard home first, then through the pages and Start drawing to the theme', async () => {
		await keyboardBefore(await shown());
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

	it('leaves its Start drawing out of reach while the page’s own is on screen, and opens it once that has gone', async () => {
		const hero = heroStart();
		await shown();
		await expect.poll(() => headerStart().element().closest('[inert]')).not.toBeNull();
		hero.style.cssText = 'position: fixed; top: -1000px';
		await expect.poll(() => headerStart().element().closest('[inert]')).toBeNull();
	});

	it('looks for the page’s own Start drawing again on each page it is shown over', async () => {
		const target = document.body.appendChild(document.createElement('div'));
		onTestFinished(() => {
			target.remove();
		});
		const header = await render(PagePart, {
			target,
			props: { component: SiteHeader, props: { current: '/about' } },
		});
		await expect.poll(() => headerStart().element().closest('[inert]')).toBeNull();
		heroStart();
		await header.rerender({ component: SiteHeader, props: { current: '/' } });
		await expect.poll(() => headerStart().element().closest('[inert]')).not.toBeNull();
	});

	it('leaves Start drawing out where the page has New world', async () => {
		await shown({ start: false });
		expect(headerStart().elements()).toHaveLength(0);
	});
});
