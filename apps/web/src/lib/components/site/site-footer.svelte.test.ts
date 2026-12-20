// The app's own styles: axe judges the footer as it is drawn.
import '../../../routes/layout.css';
import { SITE } from '@map/shared';
import axe from 'axe-core';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { keyboardBefore } from '../../testing/keyboard';
import { COMPARED } from '../compare/compared';
import { DISCORD_PATH, SITE_LINK_GROUPS, type SiteLinkGroup, WORLDS_PATH } from './site';
import SiteFooter from './site-footer.svelte';

const DARK_CLASS = 'dark';
const GROUPS: SiteLinkGroup[] = [
	{ label: 'Product', links: [{ label: 'Pricing', href: '/pricing' }] },
	{ label: 'Help', links: [{ label: 'Help', href: '/help' }] },
	{
		label: 'Community',
		links: [{ label: 'Discord', href: 'https://discord.example', external: true }],
	},
	{ label: 'Legal', links: [] },
];
const PAGES = GROUPS.flatMap((group) => group.links);

/** The footer at the foot of a page, as the site's layout holds it. */
async function shown(groups?: readonly SiteLinkGroup[]) {
	const target = document.body.appendChild(document.createElement('div'));
	onTestFinished(() => {
		target.remove();
	});
	await render(SiteFooter, { target, props: groups ? { groups } : {} });
	return target;
}

const footer = () => page.getByRole('contentinfo');
const home = () => footer().getByRole('link', { name: SITE.name });

describe('site footer', () => {
	afterEach(() => document.documentElement.classList.remove(DARK_CLASS));

	it('signs off the page with the copyright line and the wordmark, which leads home', async () => {
		await shown();
		await expect
			.element(
				footer().getByText(
					`Copyright © ${new Date().getFullYear()} ${SITE.name}. All Rights Reserved.`,
					{ exact: true },
				),
			)
			.toBeVisible();
		await expect.element(home()).toHaveAttribute('href', '/');
	});

	it('stands the mascot on its top line, over the wordmark’s kiln', async () => {
		await shown();
		const line = footer().element().getBoundingClientRect().top;
		const mascot = footer()
			.element()
			.querySelector('[data-slot="mascot"]')
			?.getBoundingClientRect();
		const kiln = home().element().querySelector('svg > g')?.getBoundingClientRect();
		if (!mascot || !kiln) throw new Error('no mascot or no kiln');
		expect(mascot.bottom).toBeCloseTo(line, 0);
		expect((mascot.left + mascot.right) / 2).toBeCloseTo((kiln.left + kiln.right) / 2, 0);
	});

	it('shows a page not built yet as plain text, dimmed and hidden from a screen reader', async () => {
		await shown([
			{ label: 'Help', links: [{ label: 'Help', href: '/help' }, { label: 'Planned' }] },
		]);
		const nav = footer().getByRole('navigation', { name: 'Site' });
		expect(nav.getByRole('link', { name: 'Planned' }).elements()).toHaveLength(0);
		await expect
			.element(nav.getByText('Planned', { exact: true }))
			.toHaveAttribute('aria-hidden', 'true');
	});

	it('leads to each of the site’s pages', async () => {
		await shown();
		const nav = footer().getByRole('navigation', { name: 'Site' });
		await expect
			.element(nav.getByRole('link', { name: 'Your worlds' }))
			.toHaveAttribute('href', WORLDS_PATH);
		await expect
			.element(nav.getByRole('link', { name: 'Changelog (opens in a new tab)' }))
			.toHaveAttribute('href', `${SITE.repository}/releases`);
		await expect
			.element(nav.getByRole('link', { name: 'Discord (opens in a new tab)' }))
			.toHaveAttribute('href', DISCORD_PATH);
		await expect.element(nav.getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help');
		await expect
			.element(nav.getByRole('link', { name: 'GitHub (opens in a new tab)' }))
			.toHaveAttribute('href', SITE.repository);
		await expect
			.element(nav.getByRole('link', { name: 'Terms' }))
			.toHaveAttribute('href', '/terms');
		for (const product of COMPARED) {
			await expect
				.element(nav.getByRole('link', { name: product.short, exact: true }))
				.toHaveAttribute('href', product.path);
		}
	});

	it('lists the site’s pages in labelled columns, leaving out a group with none, another site’s opening in a new tab', async () => {
		await shown(GROUPS);
		const nav = footer().getByRole('navigation', { name: 'Site' });
		const labels = nav
			.getByRole('heading')
			.elements()
			.map((heading) => heading.textContent?.trim());
		expect(labels).toEqual(['Product', 'Help', 'Community']);
		const links = nav.getByRole('link').elements();
		expect(links.map((link) => link.getAttribute('href'))).toEqual(PAGES.map((link) => link.href));
		const discord = nav.getByRole('link', { name: 'Discord (opens in a new tab)' });
		await expect.element(discord).toHaveAttribute('target', '_blank');
		await expect.element(discord).toHaveAttribute('rel', 'noopener noreferrer');
		await expect.element(nav.getByRole('link', { name: 'Pricing' })).not.toHaveAttribute('target');
	});

	it('is walked by the keyboard home first, then to the Discord and through its pages, each showing its focus', async () => {
		await keyboardBefore(await shown(GROUPS));
		const order = ['/', DISCORD_PATH, ...PAGES.map((link) => link.href)];
		for (const href of order) {
			await userEvent.tab();
			const focused = document.activeElement as HTMLElement;
			expect(focused.getAttribute('href')).toBe(href);
			expect(focused.matches(':focus-visible')).toBe(true);
		}
	});

	it.each(['light', DARK_CLASS])(
		'keys each column by a legend color of its own in the %s theme, and leads to the Discord from beside the wordmark',
		async (theme) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			await shown();
			const swatches = [...footer().element().querySelectorAll('[data-slot="swatch"]')];
			expect(swatches.map((swatch) => swatch.getAttribute('aria-hidden'))).toEqual(
				SITE_LINK_GROUPS.map(() => 'true'),
			);
			expect(new Set(swatches.map((swatch) => getComputedStyle(swatch).backgroundColor)).size).toBe(
				SITE_LINK_GROUPS.length,
			);
			const discord = footer().getByRole('link', { name: 'Join the Discord (opens in a new tab)' });
			await expect.element(discord).toHaveAttribute('href', DISCORD_PATH);
			await expect.element(discord).toHaveAttribute('target', '_blank');
		},
	);

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown(GROUPS);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
