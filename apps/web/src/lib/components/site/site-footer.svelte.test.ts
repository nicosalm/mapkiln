// The app's own styles: axe judges the footer as it is drawn.
import '../../../routes/layout.css';
import { SITE } from '@map/shared';
import axe from 'axe-core';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { keyboardBefore } from '../../testing/keyboard';
import { DISCORD_PATH, type SiteLinkGroup, WORLDS_PATH } from './site';
import SiteFooter from './site-footer.svelte';

// Vitest's browser has none of SvelteKit's settings.
vi.mock('$app/env/public', () => ({ TURNSTILE_SITE_KEY: undefined }));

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
const PAGES = GROUPS.flatMap((group) => group.links).filter((link) => 'href' in link);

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
			.element(footer().getByText(`© ${new Date().getFullYear()} ${SITE.name}`, { exact: true }))
			.toBeVisible();
		await expect.element(home()).toHaveAttribute('href', '/');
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
			.element(nav.getByRole('link', { name: 'GitHub (opens in a new tab)' }))
			.toHaveAttribute('href', SITE.repository);
		await expect.element(nav.getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help');
		await expect
			.element(nav.getByRole('link', { name: 'Terms' }))
			.toHaveAttribute('href', '/terms');
	});

	it.each(['Contact', 'Feedback'])(
		'opens a form from %s, and returns the keyboard to it once closed',
		async (label) => {
			await shown();
			const entry = footer().getByRole('button', { name: label });
			await entry.click();
			const dialog = page.getByRole('dialog', { name: label });
			await expect.element(dialog.getByLabelText('Message')).toHaveFocus();
			await userEvent.keyboard('{Escape}');
			await expect.element(dialog).not.toBeInTheDocument();
			await expect.element(entry).toHaveFocus();
		},
	);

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

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown(GROUPS);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
