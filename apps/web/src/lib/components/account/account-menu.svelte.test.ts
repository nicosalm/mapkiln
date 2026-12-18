// The app's own styles: axe judges the menu as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { type Mark, shownMark } from '../../account/marks';
import PagePart from '../../testing/page-part.svelte';
import AccountMenu from './account-menu.svelte';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const account = {
	name: 'Ada Lane',
	username: 'ada_lane',
	photo: PIXEL,
	karma: 7,
	marks: ['founder', 'staff'] satisfies Mark[],
};

async function shown(
	props: { account: object; onsignout?: () => void; onopen?: () => void } = { account },
) {
	const target = document.body.appendChild(document.createElement('div'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, {
		target,
		props: { component: AccountMenu, props: { onsignout: () => {}, ...props } },
	});
}

describe('account menu', () => {
	it('shows one mark, staff before founder', () => {
		expect(shownMark(['founder', 'staff'])).toBe('staff');
		expect(shownMark(['founder'])).toBe('founder');
		expect(shownMark([])).toBeUndefined();
	});

	it('opens from the avatar to the name, username, mark and karma, the person’s worlds, settings, the theme and sign out', async () => {
		const onopen = vi.fn();
		await shown({ account, onopen });
		await page.getByRole('button', { name: 'Account' }).click();
		expect(onopen).toHaveBeenCalledOnce();
		const menu = page.getByRole('menu');
		await expect.element(menu.getByText('Ada Lane')).toBeVisible();
		await expect.element(menu.getByText('@ada_lane')).toBeVisible();
		await expect.element(menu.getByText('7 karma')).toBeVisible();
		await expect.element(menu.getByText('MapKiln staff')).toBeVisible();
		await expect
			.element(menu.getByRole('menuitem', { name: 'Your worlds' }))
			.toHaveAttribute('href', '/worlds');
		await expect
			.element(menu.getByRole('menuitem', { name: 'Account settings' }))
			.toHaveAttribute('href', '/account');
		await expect
			.element(menu.getByRole('menuitem', { name: 'Admin' }))
			.toHaveAttribute('href', '/admin');
		for (const theme of ['System', 'Light', 'Dark'])
			await expect.element(menu.getByRole('menuitemradio', { name: theme })).toBeVisible();
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		// The menu is portaled to the body, outside the test's landmarks, as it is outside the page's in the app.
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	it('signs out from its last item', async () => {
		const onsignout = vi.fn();
		await shown({ account, onsignout });
		await page.getByRole('button', { name: 'Account' }).click();
		await page.getByRole('menuitem', { name: 'Sign out' }).click();
		expect(onsignout).toHaveBeenCalledOnce();
	});

	it.each([
		['not yet read', undefined],
		['none', 0],
	])('leaves out the mark and karma until an account has them: karma %s', async (_, karma) => {
		await shown({ account: { name: 'Bo Reyes', karma } });
		await page.getByRole('button', { name: 'Account' }).click();
		const menu = page.getByRole('menu');
		await expect.element(menu.getByText('Bo Reyes')).toBeVisible();
		expect(menu.getByText(/karma/).elements()).toEqual([]);
		expect(menu.getByText('MapKiln staff').elements()).toEqual([]);
		expect(menu.getByRole('menuitem', { name: 'Admin' }).elements()).toEqual([]);
	});

	it('leads a founder who is not staff to no admin area', async () => {
		await shown({ account: { name: 'Ada Lane', marks: ['founder'] } });
		await page.getByRole('button', { name: 'Account' }).click();
		const menu = page.getByRole('menu');
		await expect.element(menu.getByText('Founder')).toBeVisible();
		expect(menu.getByRole('menuitem', { name: 'Admin' }).elements()).toEqual([]);
	});
});
