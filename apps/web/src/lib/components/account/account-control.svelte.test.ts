import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { accountSession } from '../../account/session.svelte';
import PagePart from '../../testing/page-part.svelte';
import AccountControl from './account-control.svelte';

const went = vi.hoisted(() => vi.fn());
const preloaded = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('$app/navigation', () => ({ goto: went, preloadCode: preloaded }));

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
	accountSession.remembered = undefined;
});

describe('account control', () => {
	it('shows only the theme while the session is read, so nothing flashes', async () => {
		await shown();
		await expect.element(page.getByRole('button', { name: 'Dark theme' })).toBeVisible();
		expect(page.getByRole('link', { name: 'Sign in' }).elements()).toEqual([]);
		expect(page.getByRole('button', { name: 'Account' }).elements()).toEqual([]);
	});

	it('shows the account this browser last saw signed in while the session is read', async () => {
		accountSession.remembered = { id: 'u1', name: 'Ada Lane', marks: ['founder'] };
		await shown();
		await page.getByRole('button', { name: 'Account' }).click();
		await expect.element(page.getByText('Ada Lane')).toBeVisible();
		await expect.element(page.getByText('Founder')).toBeVisible();
		expect(page.getByRole('button', { name: 'Dark theme' }).elements()).toEqual([]);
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

	it('reads home’s code when the menu opens, so signing out leaves the page at once', async () => {
		accountSession.status = 'signed-in';
		accountSession.account = { id: 'u1', name: 'Ada Lane', hasPhoto: false, avatarHidden: false };
		onTestFinished(() => {
			preloaded.mockClear();
		});
		await shown();
		expect(preloaded).not.toHaveBeenCalled();
		await page.getByRole('button', { name: 'Account' }).click();
		await expect.poll(() => preloaded.mock.calls).toEqual([['/(site)']]);
	});

	it('leads home on signing out, before the account goes from under the page that showed it', async () => {
		accountSession.status = 'signed-in';
		accountSession.account = { id: 'u1', name: 'Ada Lane', hasPhoto: false, avatarHidden: false };
		const order: string[] = [];
		went.mockImplementation(async (to: string) => {
			order.push(`to ${to}`);
		});
		const signOut = vi.spyOn(accountSession, 'signOut').mockImplementation(async () => {
			order.push('signed out');
		});
		onTestFinished(() => {
			signOut.mockRestore();
			went.mockReset();
		});
		await shown();
		await page.getByRole('button', { name: 'Account' }).click();
		await page.getByRole('menuitem', { name: 'Sign out' }).click();
		await expect.poll(() => order).toEqual(['to /', 'signed out']);
	});
});
