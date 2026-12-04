// The founder lifetime against the local Supabase, on demand (`ACCOUNTS=1 pnpm --filter web
// test:e2e founder`). Stripe is not reached: the test signs the events it would send with the
// local webhook secret, so M6b's exit runs before any Stripe account exists. A purchase writes the
// founder lifetime and its mark, and its refund removes both.
import { type APIRequestContext, expect, test } from '@playwright/test';
import {
	checkoutConfigured,
	freshEmail,
	signIn,
	userIdOf,
	webhookSecret,
} from '../../../lib/testing/accounts';
import { signedHeader } from '../../../lib/testing/stripe';

const WEBHOOK = '/api/stripe/webhook';
const HTTP = { badRequest: 400 } as const;

/** An event as Stripe sends one, signed with the local secret. */
async function sendEvent(
	request: APIRequestContext,
	type: string,
	object: Record<string, unknown>,
) {
	const body = JSON.stringify({ id: `evt_test_${crypto.randomUUID()}`, type, data: { object } });
	return request.post(WEBHOOK, {
		data: body,
		headers: {
			'content-type': 'application/json',
			'stripe-signature': await signedHeader(body, webhookSecret(), Date.now()),
		},
	});
}

test('the pricing page says how many founder places are left, and whether checkout is open', async ({
	page,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	await page.goto('/pricing');
	await expect(page.getByText(/^\d+ of 200 places left/)).toBeVisible();
	await expect(
		checkoutConfigured()
			? page.getByRole('link', { name: 'Sign in to buy' })
			: page.getByText('Checkout is not open yet.'),
	).toBeVisible();
});

test('a founder purchase writes the founder lifetime and its mark, and its refund removes both', async ({
	page,
	request,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	test.skip(!webhookSecret(), 'set STRIPE_WEBHOOK_SECRET in apps/web/.dev.vars');
	const email = freshEmail('founder');
	await signIn(page, email, '/account');
	const payment = `pi_test_${crypto.randomUUID()}`;
	const paid = await sendEvent(request, 'checkout.session.completed', {
		id: `cs_test_${crypto.randomUUID()}`,
		client_reference_id: await userIdOf(email),
		payment_intent: payment,
		payment_status: 'paid',
		metadata: { product: 'founder_lifetime' },
	});
	expect(await paid.json()).toEqual({ outcome: 'recorded' });

	const plan = page.locator('dd').filter({ hasText: /^(Free|Founder lifetime)$/ });
	await page.reload();
	await expect(plan).toHaveText('Founder lifetime');
	await page.getByRole('button', { name: 'Account', exact: true }).click();
	await expect(page.getByRole('menu').getByText('Founder', { exact: true })).toBeVisible();
	await page.keyboard.press('Escape');

	const refunded = await sendEvent(request, 'charge.refunded', {
		payment_intent: payment,
		refunded: true,
	});
	expect(await refunded.json()).toEqual({ outcome: 'ended' });
	await page.reload();
	await expect(plan).toHaveText('Free');
	await page.getByRole('button', { name: 'Account', exact: true }).click();
	await expect(page.getByRole('menu').getByText('Founder', { exact: true })).toHaveCount(0);

	const forged = await request.post(WEBHOOK, {
		data: '{}',
		headers: { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=00' },
	});
	expect(forged.status()).toBe(HTTP.badRequest);
});
