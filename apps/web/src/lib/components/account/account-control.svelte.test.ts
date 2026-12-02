import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { accountSession } from '../../account/session.svelte';
import PagePart from '../../testing/page-part.svelte';
import AccountControl from './account-control.svelte';

async function shown() {
	const target = document.body.appendChild(document.createElement('div'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, { target, props: { component: AccountControl } });
}

afterEach(() => {
	accountSession.status = 'loading';
	accountSession.account = undefined;
});

describe('account control', () => {
	it('shows only the theme while the session is read, so nothing flashes', async () => {
		await shown();
		await expect.element(page.getByRole('button', { name: 'Dark theme' })).toBeVisible();
		expect(page.getByRole('link', { name: 'Sign in' }).elements()).toEqual([]);
		expect(page.getByRole('button', { name: 'Account' }).elements()).toEqual([]);
	});

	it('offers a guest Sign in, returning to this page', async () => {
		accountSession.status = 'guest';
		await shown();
		const signIn = page.getByRole('link', { name: 'Sign in' });
		await expect
			.element(signIn)
			.toHaveAttribute('href', expect.stringMatching(/^\/sign-in\?next=/));
	});

	it('never offers Sign in where the site has no accounts', async () => {
		accountSession.status = 'unavailable';
		await shown();
		await expect.element(page.getByRole('button', { name: 'Dark theme' })).toBeVisible();
		expect(page.getByRole('link', { name: 'Sign in' }).elements()).toEqual([]);
	});

	it('shows the account menu to someone signed in, in place of the theme button', async () => {
		accountSession.status = 'signed-in';
		accountSession.account = { id: 'u1', name: 'Ada Lane', hasPhoto: false, avatarHidden: false };
		await shown();
		await expect.element(page.getByRole('button', { name: 'Account' })).toBeVisible();
		expect(page.getByRole('button', { name: 'Dark theme' }).elements()).toEqual([]);
	});
});
