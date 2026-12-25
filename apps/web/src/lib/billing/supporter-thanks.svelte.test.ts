// The app's own styles: axe judges contrast as the dialog is drawn.
import '../../routes/layout.css';
import type { SupabaseClient } from '@supabase/supabase-js';
import axe from 'axe-core';
import { prefersReducedMotion } from 'svelte/motion';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import { keptBilling } from './supporter';
import SupporterThanks from './supporter-thanks.svelte';

const ACCOUNT = 'acct-1';
const PAST_WAITING_MS = 61_000;

/** Someone back from Stripe's checkout, whose subscription Postgres holds already or does not yet. */
async function back({ subscribed }: { subscribed: boolean }) {
	localStorage.clear();
	const billing = { customer: subscribed ? 'cus_1' : null, subscribed };
	const client = {
		rpc: async (name: string) => ({
			data: name === 'my_billing' ? { ...billing } : [],
			error: null,
		}),
	} as unknown as SupabaseClient;
	const onconfirmed = vi.fn();
	const props = $state({ open: true, client, accountId: ACCOUNT, onconfirmed });
	await render(SupporterThanks, { target: frame(), props });
	return { billing, onconfirmed, props };
}

/** As for someone who asked their computer for less motion, until the test ends. */
function withoutMotion() {
	const still = vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(true);
	onTestFinished(() => still.mockRestore());
}

const thanks = () => page.getByRole('dialog', { name: 'Thank you for supporting MapKiln' });
const confetti = () => document.querySelectorAll('[data-slot="confetti"]').length;

describe('the thanks for a new Supporter', () => {
	it('says what Supporter adds, and marks the plan as theirs', async () => {
		const { onconfirmed } = await back({ subscribed: true });
		await expect.element(thanks()).toBeVisible();
		await expect.element(thanks().getByText('Your plan')).toBeVisible();
		for (const added of ['50', '10', 'Up to 8K', 'All of it', 'Personal and commercial'])
			await expect.element(thanks().getByText(added, { exact: true })).toBeVisible();
		expect(onconfirmed).toHaveBeenCalledOnce();
		expect(keptBilling(ACCOUNT)?.subscribed).toBe(true);
	});

	it('waits for Stripe where its confirmation comes after the buyer does', async () => {
		const { billing, onconfirmed } = await back({ subscribed: false });
		await expect.element(thanks().getByText(/Waiting for Stripe/)).toBeVisible();
		expect(onconfirmed).not.toHaveBeenCalled();
		Object.assign(billing, { customer: 'cus_1', subscribed: true });
		await expect.poll(() => onconfirmed.mock.calls.length, { timeout: 5_000 }).toBe(1);
		await expect.element(thanks().getByText('Your plan')).toBeVisible();
		await expect.element(thanks().getByRole('status')).not.toBeInTheDocument();
	});

	it('says what to do where Stripe takes too long', async () => {
		await back({ subscribed: false });
		await expect.element(thanks().getByText(/Waiting for Stripe/)).toBeVisible();
		const now = Date.now.bind(Date);
		const clock = vi.spyOn(Date, 'now').mockImplementation(() => now() + PAST_WAITING_MS);
		onTestFinished(() => clock.mockRestore());
		await expect.element(thanks().getByText(/Reload this page in a few minutes/)).toBeVisible();
	});

	it.each([
		['its button', () => thanks().getByRole('button', { name: 'Get back to your worlds' }).click()],
		['Escape', () => userEvent.keyboard('{Escape}')],
	])('closes by %s', async (_way, close) => {
		const { props } = await back({ subscribed: true });
		await expect.element(thanks()).toBeVisible();
		await close();
		await expect.element(thanks()).not.toBeInTheDocument();
		expect(props.open).toBe(false);
	});

	it('throws its confetti once', async () => {
		await back({ subscribed: true });
		await expect.element(thanks()).toBeVisible();
		expect(confetti()).toBe(1);
		await expect.poll(confetti, { timeout: 6_000 }).toBe(0);
	});

	it('throws none where motion is unwanted', async () => {
		withoutMotion();
		await back({ subscribed: true });
		await expect.element(thanks()).toBeVisible();
		expect(confetti()).toBe(0);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		withoutMotion();
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await back({ subscribed: true });
		await expect.element(thanks().getByText('Your plan')).toBeVisible();
		expect((await axe.run(thanks().element())).violations).toEqual([]);
	});
});
