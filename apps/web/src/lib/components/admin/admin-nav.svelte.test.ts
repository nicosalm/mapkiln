// The app's own styles: axe judges contrast as the tabs are drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import AdminNav from './admin-nav.svelte';

const tab = (name: string | RegExp) =>
	page.getByRole('navigation', { name: 'Admin panel' }).getByRole('link', { name });

describe('the admin area’s tabs', () => {
	it('mark the page open, an account’s own page among the accounts', async () => {
		await render(AdminNav, {
			target: frame(760),
			props: { path: '/admin/accounts/abc', waiting: 0 },
		});
		await expect.element(tab('Accounts')).toHaveAttribute('aria-current', 'page');
		await expect.element(tab('Flags')).not.toHaveAttribute('aria-current');
		await expect.element(tab('Stats')).toHaveAttribute('href', '/admin/stats');
		await expect.element(tab('Rules')).toHaveAttribute('href', '/admin/rules');
		await expect.element(tab('Settings')).toHaveAttribute('href', '/admin/settings');
	});

	it('say how many flagged worlds wait for review, and nothing when none do', async () => {
		await render(AdminNav, { target: frame(760), props: { path: '/admin/flags', waiting: 3 } });
		await expect.element(tab('Flags 3 waiting')).toHaveAttribute('aria-current', 'page');
		document.body.replaceChildren();
		await render(AdminNav, { target: frame(760), props: { path: '/admin/codes', waiting: 0 } });
		expect(tab('Flags').element().textContent?.trim()).toBe('Flags');
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(AdminNav, { target: frame(760), props: { path: '/admin/flags', waiting: 12 } });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
