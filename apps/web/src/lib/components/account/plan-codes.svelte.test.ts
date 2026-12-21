// The app's own styles: axe judges contrast as the form is drawn.
import '../../../routes/layout.css';
import type { SupabaseClient } from '@supabase/supabase-js';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { REDEEM_MESSAGES } from '../../account/codes';
import { PORTAL_API } from '../../billing/supporter';
import { DARK_CLASS, frame } from '../landing/test-frame';
import PlanCodes from './plan-codes.svelte';

const ENDS = '2027-01-02T12:00:00Z';
const ACCOUNT = 'acct-1';
const SUPPORTER_ROW = {
	tier: 'supporter',
	product: null,
	starts_at: '2026-12-01T00:00:00Z',
	ends_at: null,
	running: true,
};

/** The account's rows as Postgres gives them to it, each running or not, which redeeming adds to. */
function account(billing = { customer: null as string | null, subscribed: false }) {
	localStorage.clear();
	const rows: {
		tier: string;
		product: string | null;
		starts_at: string;
		ends_at: string | null;
		running: boolean;
	}[] = [];
	const client = {
		rpc: async (name: string) => ({
			data: name === 'my_billing' ? { ...billing } : [...rows],
			error: null,
		}),
	} as unknown as SupabaseClient;
	return { client, rows, billing };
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
		answers(200, { tier: 'supporter', endsAt: ENDS }, () =>
			rows.push({
				tier: 'supporter',
				product: null,
				starts_at: '2026-12-01T00:00:00Z',
				ends_at: ENDS,
				running: true,
			}),
		);
		await render(PlanCodes, { target: frame(640), props: { client, accountId: ACCOUNT } });
		await expect.element(page.getByText('Free.')).toBeVisible();
		await page.getByLabelText('Redeem a code').fill('beta-aaaa-bbbb-cccc');
		await userEvent.keyboard('{Enter}');
		await expect.element(page.getByText('Supporter, until Jan 2, 2027.')).toBeVisible();
		await expect.element(page.getByLabelText('Redeem a code')).toHaveValue('');
	});

	it('says why a code redeems nothing', async () => {
		answers(404, { message: REDEEM_MESSAGES.nothing });
		await render(PlanCodes, {
			target: frame(640),
			props: { client: account().client, accountId: ACCOUNT },
		});
		await page.getByLabelText('Redeem a code').fill('nope');
		await page.getByRole('button', { name: 'Redeem' }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(REDEEM_MESSAGES.nothing);
	});

	it('opens Stripe’s portal for an account that has been a customer', async () => {
		const { client } = account({ customer: 'cus_1', subscribed: true });
		const send = answers(200, { url: 'https://billing.stripe.test/p_1' });
		const go = vi.fn();
		await render(PlanCodes, { target: frame(640), props: { client, accountId: ACCOUNT, go } });
		await page.getByRole('button', { name: 'Manage billing' }).click();
		await expect.poll(() => go.mock.calls[0]?.[0]).toBe('https://billing.stripe.test/p_1');
		expect(send).toHaveBeenCalledWith(PORTAL_API, expect.objectContaining({ method: 'POST' }));
	});

	it('back from checkout, waits for the subscription and then shows it', async () => {
		const { client, rows, billing } = account();
		await render(PlanCodes, {
			target: frame(640),
			props: { client, accountId: ACCOUNT, awaitCheckout: true },
		});
		await expect.element(page.getByText(/Waiting for Stripe/)).toBeVisible();
		rows.push(SUPPORTER_ROW);
		Object.assign(billing, { customer: 'cus_1', subscribed: true });
		await expect.element(page.getByText('Supporter, with no end date.')).toBeVisible();
		await expect.element(page.getByText(/Waiting for Stripe/)).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Manage billing' })).toBeVisible();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(PlanCodes, {
			target: frame(640),
			props: { client: account().client, accountId: ACCOUNT },
		});
		await expect.element(page.getByText('Free.')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
