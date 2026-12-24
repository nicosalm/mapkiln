// The app's own styles: axe judges contrast as the buttons are drawn.
import '../../routes/layout.css';
import type { SupabaseClient } from '@supabase/supabase-js';
import axe from 'axe-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { accountSession } from '../account/session.svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import { SUPPORTER_PRICE } from './prices';
import SubscribeButtons from './subscribe-buttons.svelte';
import { CHECKOUT_API, REFUSAL_MESSAGES } from './supporter';

const ACCOUNT = { id: 'acct-1', name: 'Ada' };
/** Each button names what it charges. */
const YEARLY = `Subscribe for ${SUPPORTER_PRICE.year}/year`;
const MONTHLY = `Subscribe for ${SUPPORTER_PRICE.month}/month`;

const billingClient = (subscribed: boolean) =>
	({
		rpc: async () => ({ data: { customer: subscribed ? 'cus_1' : null, subscribed }, error: null }),
	}) as unknown as SupabaseClient;

const answering = (status: number, body: unknown) =>
	vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

beforeEach(() => {
	localStorage.clear();
	accountSession.status = 'signed-in';
	accountSession.account = ACCOUNT;
});

describe('Supporter’s buttons on Pricing', () => {
	it('send a visitor to sign in, and back to Pricing', async () => {
		accountSession.status = 'guest';
		accountSession.account = undefined;
		await render(SubscribeButtons, { target: frame(360), props: { client: undefined } });
		const yearly = page.getByRole('link', { name: YEARLY });
		await expect.element(yearly).toHaveAttribute('href', expect.stringContaining('/sign-in?'));
		await expect.element(page.getByRole('link', { name: MONTHLY })).toBeVisible();
	});

	it('open the checkout at the interval pressed for the account signed in', async () => {
		const send = answering(200, { url: 'https://checkout.stripe.test/cs_1' });
		const go = vi.fn();
		await render(SubscribeButtons, {
			target: frame(360),
			props: { client: billingClient(false), send, go },
		});
		await page.getByRole('button', { name: MONTHLY }).click();
		await expect.poll(() => go.mock.calls[0]?.[0]).toBe('https://checkout.stripe.test/cs_1');
		const [url, init] = send.mock.calls[0] ?? [];
		expect(url).toBe(CHECKOUT_API);
		expect(JSON.parse(String(init?.body))).toEqual({ interval: 'month' });
	});

	it('say why no checkout opened, and let it be pressed again', async () => {
		const send = answering(503, { reason: 'unavailable' });
		await render(SubscribeButtons, {
			target: frame(360),
			props: { client: billingClient(false), send, go: vi.fn() },
		});
		await page.getByRole('button', { name: YEARLY }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(REFUSAL_MESSAGES.unavailable);
		await expect.element(page.getByRole('button', { name: YEARLY })).toBeEnabled();
	});

	it('give an account that subscribes Stripe’s portal in place of a second subscription', async () => {
		await render(SubscribeButtons, { target: frame(360), props: { client: billingClient(true) } });
		await expect.element(page.getByRole('button', { name: 'Manage billing' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: YEARLY })).not.toBeInTheDocument();
	});

	it.each(['light', DARK_CLASS])('pass axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(SubscribeButtons, { target: frame(360), props: { client: billingClient(false) } });
		await expect.element(page.getByRole('button', { name: YEARLY })).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
