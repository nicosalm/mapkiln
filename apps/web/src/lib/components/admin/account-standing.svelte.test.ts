// The app's own styles: axe judges contrast as the buttons are drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../../testing/page-part.svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import AccountStanding from './account-standing.svelte';

const EMAIL = 'bo@example.com';
const shown = (
	props: { email?: string | null; suspendedAt?: string | null; self?: boolean } = {},
) =>
	render(PagePart, {
		target: frame(560),
		props: {
			component: AccountStanding,
			props: { email: EMAIL, suspendedAt: null, self: false, ...props },
		},
	});
const button = (name: string) => page.getByRole('button', { name, exact: true });
const actionOf = () =>
	page.getByRole('dialog').element().querySelector('form')?.getAttribute('action');

describe('an account’s standing', () => {
	it('is suspended from a button that asks why', async () => {
		await shown();
		await button('Suspend').click();
		await expect.element(page.getByRole('dialog', { name: 'Suspend this account' })).toBeVisible();
		await expect.element(page.getByLabelText('Reason')).toBeRequired();
		expect(actionOf()).toBe('?/suspend');
	});

	it('has its suspension ended while it is suspended', async () => {
		await shown({ suspendedAt: '2026-12-03T10:00:00Z' });
		await expect.element(button('Suspend')).not.toBeInTheDocument();
		await button('End suspension').click();
		await expect.element(page.getByRole('dialog')).toBeVisible();
		expect(actionOf()).toBe('?/unsuspend');
	});

	it('is deleted only with its email typed to confirm', async () => {
		await shown();
		await button('Delete account').click();
		await expect.element(page.getByLabelText(`Type ${EMAIL} to confirm`)).toBeRequired();
		expect(actionOf()).toBe('?/delete');
	});

	it.each([
		['its owner’s own account', { self: true }, 'Suspend'],
		['an account with no email to confirm with', { email: null }, 'Delete account'],
	])('cannot be changed for %s, and says why', async (_, props, name) => {
		await shown(props);
		await expect.element(button(name)).toHaveAttribute('aria-disabled', 'true');
		(button(name).element() as HTMLElement).focus();
		await expect
			.element(page.getByText(/^(You cannot do this to your own|This account has no email)/))
			.toBeVisible();
		(button(name).element() as HTMLElement).click();
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
