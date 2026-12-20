// The app's own styles: axe judges contrast as the page part is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { UNNAMED_USER } from '../../account/initials';
import type { Redemption } from '../../server/admin/codes';
import { DARK_CLASS, frame } from '../landing/test-frame';
import BatchRedemptions from './batch-redemptions.svelte';

const REDEMPTIONS: Redemption[] = [
	{
		accountId: '00000000-0000-4000-8000-000000000001',
		name: 'Ada Lovelace',
		username: 'ada',
		email: 'ada@example.com',
		code: 'SITE-AAAA-BBBB-CCCC',
		redeemedAt: '2026-12-18T10:00:00Z',
	},
	{
		accountId: '00000000-0000-4000-8000-000000000002',
		name: null,
		username: 'bo',
		email: null,
		code: 'SITE-AAAA-BBBB-CCCC',
		redeemedAt: '2026-12-17T10:00:00Z',
	},
];

describe('who redeemed a batch', () => {
	it('lists each account with its name, username, email, code and day, leading to its page', async () => {
		await render(BatchRedemptions, { target: frame(760), props: { redemptions: REDEMPTIONS } });
		const rows = page.getByRole('list', { name: 'Redemptions' }).getByRole('listitem');
		const ada = rows.nth(0).getByRole('link');
		await expect
			.element(ada)
			.toHaveAttribute('href', `/admin/accounts/${REDEMPTIONS[0].accountId}`);
		await expect.element(ada.getByText('Ada Lovelace')).toBeVisible();
		await expect.element(ada.getByText('@ada, ada@example.com')).toBeVisible();
		await expect.element(rows.nth(0).getByText('SITE-AAAA-BBBB-CCCC')).toBeVisible();
		await expect.element(rows.nth(0).getByText('Redeemed Dec 18, 2026')).toBeVisible();
		await expect.element(rows.nth(1).getByRole('link').getByText(UNNAMED_USER)).toBeVisible();
		await expect
			.element(rows.nth(1).getByRole('link').getByText('@bo', { exact: true }))
			.toBeVisible();
	});

	it('says when nothing is redeemed yet', async () => {
		await render(BatchRedemptions, { target: frame(760), props: { redemptions: [] } });
		await expect.element(page.getByText('No code in this batch is redeemed yet.')).toBeVisible();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(BatchRedemptions, { target: frame(760), props: { redemptions: REDEMPTIONS } });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
