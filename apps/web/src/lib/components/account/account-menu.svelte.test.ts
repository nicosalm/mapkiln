// The app's own styles: axe judges the menu as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { Mark } from '../../account/marks';
import PagePart from '../../testing/page-part.svelte';
import AccountMenu from './account-menu.svelte';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const account = {
	name: 'Ada Lane',
	username: 'ada_lane',
	photo: PIXEL,
	karma: 7,
	marks: ['staff'] satisfies Mark[],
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
	it('opens from the avatar to the name, username, mark and karma, the person’s worlds, settings, the theme and sign out', async () => {
		const onopen = vi.fn();
		await shown({ account, onopen });
		await page.getByRole('button', { name: 'Account' }).click();
		expect(onopen).toHaveBeenCalledOnce();
		const menu = page.getByRole('menu');
		await expect.element(menu.getByText('Ada Lane')).toBeVisible();
		await expect.element(menu.getByText('@ada_lane')).toBeVisible();
		await expect.element(menu.getByText('7 karma')).toBeVisible();
		await expect.element(menu.getByText('MapKiln staff')).toBeInTheDocument();
		await expect
			.element(menu.getByRole('menuitem', { name: 'Your worlds' }))
			.toHaveAttribute('href', '/worlds');
		await expect
			.element(menu.getByRole('menuitem', { name: 'Account settings' }))
			.toHaveAttribute('href', '/account');
		await expect
			.element(menu.getByRole('menuitem', { name: 'Admin panel' }))
			.toHaveAttribute('href', '/admin');
		for (const theme of ['System', 'Light', 'Dark'])
			await expect.element(menu.getByRole('menuitemradio', { name: theme })).toBeVisible();
		// Karma glows for as long as the menu is open.
		const ending = document
			.getAnimations()
			.filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
		await Promise.all(ending.map((animation) => animation.finished));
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
		await shown({ account: { id: 'u2', name: 'Bo Reyes', karma } });
		await page.getByRole('button', { name: 'Account' }).click();
		const menu = page.getByRole('menu');
		await expect.element(menu.getByText('Bo Reyes')).toBeVisible();
		expect(menu.getByText(/karma/).elements()).toEqual([]);
		expect(menu.getByText('MapKiln staff').elements()).toEqual([]);
		expect(menu.getByRole('menuitem', { name: 'Admin panel' }).elements()).toEqual([]);
	});

	it('leads to the person’s profile from its head', async () => {
		await shown();
		await page.getByRole('button', { name: 'Account' }).click();
		const menu = page.getByRole('menu');
		await expect
			.element(menu.getByRole('menuitem', { name: /^Ada Lane/ }))
			.toHaveAttribute('href', '/u/ada_lane');
	});

	it.each([
		['light', false],
		['dark', true],
	])(
		'keeps the staff mark in its color while the head is pointed at, in the %s theme',
		async (_, dark) => {
			document.documentElement.classList.toggle('dark', dark);
			onTestFinished(() => {
				document.documentElement.classList.remove('dark');
			});
			await shown();
			await page.getByRole('button', { name: 'Account' }).click();
			const head = page.getByRole('menu').getByRole('menuitem', { name: /^Ada Lane/ });
			const stroke = head.element().querySelector('.lucide-flame path');
			if (!stroke) throw new Error('no staff mark in the head');
			const before = getComputedStyle(stroke).stroke;
			await head.hover();
			await expect.element(head).toHaveAttribute('data-highlighted');
			expect(getComputedStyle(stroke).stroke).toBe(before);
		},
	);

	it('keeps karma lit while its head is pointed at', async () => {
		await shown();
		await page.getByRole('button', { name: 'Account' }).click();
		const menu = page.getByRole('menu');
		const figure = menu.getByText('7 karma').element();
		// Its glow held at one moment, so the color can be compared.
		for (const animation of figure.getAnimations()) {
			animation.pause();
			animation.currentTime = 0;
		}
		const before = getComputedStyle(figure).color;
		const head = menu.getByRole('menuitem', { name: /^Ada Lane/ });
		await head.hover();
		await expect.element(head).toHaveAttribute('data-highlighted');
		expect(getComputedStyle(figure).color).toBe(before);
	});

	it('leads to no profile until the username is known', async () => {
		await shown({ account: { id: 'u2', name: 'Bo Reyes' } });
		await page.getByRole('button', { name: 'Account' }).click();
		const menu = page.getByRole('menu');
		await expect.element(menu.getByText('Bo Reyes')).toBeVisible();
		expect(menu.getByRole('menuitem', { name: /Bo Reyes/ }).elements()).toEqual([]);
	});
});
