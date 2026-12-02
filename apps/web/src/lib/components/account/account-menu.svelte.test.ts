// The app's own styles: axe judges the menu as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { type MockAccount, shownMark } from '../../account/mock-account';
import PagePart from '../../testing/page-part.svelte';
import AccountMenu from './account-menu.svelte';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const account: MockAccount = {
	name: 'Ada Lane',
	photo: PIXEL,
	email: 'ada@example.com',
	karma: 7,
	createdAt: '2026-11-23',
	marks: ['founder', 'staff'],
};

async function shown() {
	const target = document.body.appendChild(document.createElement('div'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, { target, props: { component: AccountMenu, props: { account } } });
}

describe('account menu', () => {
	it('shows one mark, staff before founder', () => {
		expect(shownMark(['founder', 'staff'])).toBe('staff');
		expect(shownMark(['founder'])).toBe('founder');
		expect(shownMark([])).toBeUndefined();
	});

	it('opens from the avatar to the name, mark and karma, settings, the theme and sign out', async () => {
		await shown();
		await page.getByRole('button', { name: 'Account' }).click();
		const menu = page.getByRole('menu');
		await expect.element(menu.getByText('Ada Lane')).toBeVisible();
		await expect.element(menu.getByText('7 karma')).toBeVisible();
		await expect.element(menu.getByText('MapKiln staff')).toBeVisible();
		await expect
			.element(menu.getByRole('menuitem', { name: 'Account settings' }))
			.toHaveAttribute('href', '/account');
		for (const theme of ['System', 'Light', 'Dark'])
			await expect.element(menu.getByRole('menuitemradio', { name: theme })).toBeVisible();
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		// The menu is portaled to the body, outside the test's landmarks, as it is outside the page's in the app.
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});
});
