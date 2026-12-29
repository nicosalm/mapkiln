import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { Signups } from '../../admin/signups';
import SignupsPart from '../../testing/signups-part.svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';

const ADA = '11111111-1111-4111-8111-111111111111';
const FOUND: Signups = {
	total: 4,
	returned: 1,
	withWorlds: 2,
	methods: [
		{ method: 'google', count: 3 },
		{ method: 'email', count: 1 },
	],
	items: [
		{
			id: ADA,
			email: 'ada@example.com',
			displayName: 'Ada Lane',
			username: 'ada_lane',
			photo: null,
			createdAt: '2026-12-01T09:30:00Z',
			method: 'google',
			worlds: 1,
		},
	],
};
const DAYS = [{ day: '2026-12-01', count: 4 }];

const column = () => page.getByRole('button', { name: /^4 accounts/ });
const dialog = () => page.getByRole('dialog', { name: 'Sign-ups on Dec 1' });
const shown = (load: () => Promise<Signups> = async () => FOUND) =>
	render(SignupsPart, { target: frame(640), props: { days: DAYS, load } });

describe('who signed up on a day', () => {
	it('counts those who came back and made a world, and leads to each account', async () => {
		await shown();
		await column().click();
		await expect.element(dialog().getByText('1 (25%)')).toBeVisible();
		await expect.element(dialog().getByText('2 (50%)')).toBeVisible();
		await expect.element(dialog().getByText('Google 3, Email 1')).toBeVisible();
		await expect.element(dialog().getByText('The first 1 of 4 are listed.')).toBeVisible();
		await expect
			.element(dialog().getByRole('link', { name: /Ada Lane/ }))
			.toHaveAttribute('href', `/admin/accounts/${ADA}`);
	});

	// Regression: closed after a click, it gave the focus back to the column, which kept a ring round it.
	it('leaves no ring on the column a click opened it from, and goes back there for the keyboard', async () => {
		await shown();
		await column().click();
		await expect.element(dialog()).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.element(dialog()).not.toBeInTheDocument();
		await expect.element(column()).not.toHaveFocus();

		(column().element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(dialog()).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.element(dialog()).not.toBeInTheDocument();
		await expect.element(column()).toHaveFocus();
	});

	it('says where they could not be loaded, and tries again', async () => {
		const load = vi.fn<() => Promise<Signups>>().mockRejectedValueOnce(new Error('unreachable'));
		load.mockResolvedValue(FOUND);
		await shown(load);
		await column().click();
		await expect.element(dialog().getByRole('alert')).toBeVisible();
		await dialog().getByRole('button', { name: 'Try again' }).click();
		await expect.element(dialog().getByText('Ada Lane')).toBeVisible();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown();
		await column().click();
		await expect.element(dialog().getByText('Ada Lane')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
