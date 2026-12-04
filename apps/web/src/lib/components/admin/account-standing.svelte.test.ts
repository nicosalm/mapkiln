// The app's own styles: axe judges contrast as the forms are drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import AccountStanding from './account-standing.svelte';

const EMAIL = 'bo@example.com';

describe('an account’s standing', () => {
	it('is suspended, or the suspension ended, and deleted with its email typed to confirm', async () => {
		await render(AccountStanding, {
			target: frame(560),
			props: { email: EMAIL, suspendedAt: null, self: false },
		});
		await expect.element(page.getByRole('button', { name: 'Suspend' })).toBeVisible();
		await expect.element(page.getByLabelText(`Type ${EMAIL} to confirm`)).toHaveValue('');
		await expect.element(page.getByRole('button', { name: 'Delete account' })).toBeVisible();
	});

	it('says since when an account is suspended, and ends it', async () => {
		await render(AccountStanding, {
			target: frame(560),
			props: { email: EMAIL, suspendedAt: '2026-12-03T10:00:00Z', self: false },
		});
		await expect
			.element(page.getByRole('heading', { name: 'Suspended since Dec 3, 2026' }))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: 'End suspension' })).toBeVisible();
	});

	it('leaves an admin’s own account to their account settings', async () => {
		await render(AccountStanding, {
			target: frame(560),
			props: { email: EMAIL, suspendedAt: null, self: true },
		});
		await expect.element(page.getByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
		await expect.element(page.getByText(/your own account/)).toBeVisible();
	});

	it('is filled in from the keyboard alone, in the order it reads', async () => {
		await render(AccountStanding, {
			target: frame(560),
			props: { email: EMAIL, suspendedAt: null, self: false },
		});
		// From the first field: a first Tab from the page itself may land outside the test's frame.
		(page.getByLabelText('Reason').first().element() as HTMLElement).focus();
		for (const next of [
			page.getByRole('button', { name: 'Suspend' }),
			page.getByLabelText('Reason').nth(1),
			page.getByLabelText(`Type ${EMAIL} to confirm`),
			page.getByRole('button', { name: 'Delete account' }),
		]) {
			await userEvent.tab();
			await expect.element(next).toHaveFocus();
		}
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(AccountStanding, {
			target: frame(560),
			props: { email: EMAIL, suspendedAt: null, self: false, message: 'Enter a reason.' },
		});
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
