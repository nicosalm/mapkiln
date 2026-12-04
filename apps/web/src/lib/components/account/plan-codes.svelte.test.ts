// The app's own styles: axe judges contrast as the form is drawn.
import '../../../routes/layout.css';
import type { SupabaseClient } from '@supabase/supabase-js';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { REDEEM_MESSAGES } from '../../account/codes';
import { DARK_CLASS, frame } from '../landing/test-frame';
import PlanCodes from './plan-codes.svelte';

const ENDS = '2027-01-02T12:00:00Z';

/** The account's rows as Postgres gives them to it, each running or not, which redeeming adds to. */
function account() {
	const rows: {
		tier: string;
		product: string | null;
		starts_at: string;
		ends_at: string | null;
		running: boolean;
	}[] = [];
	const client = {
		rpc: async () => ({ data: [...rows], error: null }),
	} as unknown as SupabaseClient;
	return { client, rows };
}

/** The server's answer to a code. */
function answers(status: number, body: unknown, then?: () => void) {
	const send = vi.fn(async () => {
		then?.();
		return new Response(JSON.stringify(body), { status });
	});
	vi.stubGlobal('fetch', send);
	onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	return send;
}

describe('the plan and codes on the account page', () => {
	it('shows the plan, and a code redeemed from the keyboard puts the account on its tier', async () => {
		const { client, rows } = account();
		answers(200, { tier: 'regular', endsAt: ENDS }, () =>
			rows.push({
				tier: 'regular',
				product: null,
				starts_at: '2026-12-01T00:00:00Z',
				ends_at: ENDS,
				running: true,
			}),
		);
		await render(PlanCodes, { target: frame(640), props: { client } });
		await expect.element(page.getByText('Free')).toBeVisible();
		await page.getByLabelText('Redeem a code').fill('beta-aaaa-bbbb-cccc');
		await userEvent.keyboard('{Enter}');
		await expect.element(page.getByText('Regular until Jan 2, 2027')).toBeVisible();
		await expect.element(page.getByLabelText('Redeem a code')).toHaveValue('');
	});

	it('waits for a purchase back from Stripe until it shows in the plan', async () => {
		const { client, rows } = account();
		const onfounder = vi.fn();
		await render(PlanCodes, {
			target: frame(640),
			props: { client, awaitFounder: true, onfounder },
		});
		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent(
				'Payment received. The founder lifetime shows here once Stripe confirms it.',
			);
		// The webhook writes the row; the next read, a poll later, finds it.
		rows.push({
			tier: 'ultimate',
			product: 'founder_lifetime',
			starts_at: '2026-12-01T00:00:00Z',
			ends_at: null,
			running: true,
		});
		await expect.element(page.getByText('Founder lifetime')).toBeVisible();
		expect(onfounder).toHaveBeenCalledOnce();
		expect(page.getByRole('status').elements()).toEqual([]);
	});

	it('says why a code redeems nothing', async () => {
		answers(404, { message: REDEEM_MESSAGES.nothing });
		await render(PlanCodes, { target: frame(640), props: { client: account().client } });
		await page.getByLabelText('Redeem a code').fill('nope');
		await page.getByRole('button', { name: 'Redeem' }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(REDEEM_MESSAGES.nothing);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(PlanCodes, { target: frame(640), props: { client: account().client } });
		await expect.element(page.getByText('Free')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
