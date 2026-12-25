<!--
	The thanks for a new Supporter, over Your worlds as they come back from Stripe's checkout (PLAN
	D162), with what Supporter adds. The account's billing is read again until the subscription shows
	in it, since Stripe's webhook may arrive after the buyer does.
-->
<script lang="ts">
	import { readTier } from '../account/plan';
	import { CHEST_OPEN } from '../components/brand/scenes/chest-open';
	import Busy from '../components/busy.svelte';
	import { TAG } from '../styles/surfaces.js';
	import type { Supabase } from '../supabase/types';
	import { SUPPORTER_ADDS } from './plan-rows';
	import { readBilling } from './supporter';
	import SupporterDialog from './supporter-dialog.svelte';

	let {
		open = $bindable(),
		client,
		accountId,
		onconfirmed,
	}: {
		open: boolean;
		client: Supabase | undefined;
		/** Whose subscription it is, once the session is read. */
		accountId: string | undefined;
		/** The account holds Supporter: what the page shows of its plan is out of date. */
		onconfirmed: () => void;
	} = $props();

	/** How often the billing is read while the subscription is awaited, and for how long at most. */
	const AWAIT_EVERY_MS = 2_000;
	const AWAIT_FOR_MS = 60_000;

	/** Nothing until the billing has been read once: it nearly always holds the subscription by then. */
	let payment = $state<'waiting' | 'late' | 'confirmed'>();

	$effect(() => {
		if (!open || !client || !accountId) return;
		const [asked, whose] = [client, accountId];
		const startedMs = Date.now();
		let timer: ReturnType<typeof setTimeout> | undefined;
		let stopped = false;
		async function look() {
			const billing = await readBilling(asked, whose).catch(() => undefined);
			if (stopped) return;
			if (billing?.subscribed) {
				payment = 'confirmed';
				// Kept for the next page that marks the account's plan.
				void readTier(asked, whose).catch(() => undefined);
				onconfirmed();
			} else if (Date.now() - startedMs > AWAIT_FOR_MS) {
				payment = 'late';
			} else {
				payment = 'waiting';
				timer = setTimeout(() => void look(), AWAIT_EVERY_MS);
			}
		}
		void look();
		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	});
</script>

<SupporterDialog
	bind:open
	title="Thank you for supporting MapKiln"
	text="Your subscription helps pay for MapKiln’s servers and for the work that goes into it, so that anyone can make maps here for free."
	scene={CHEST_OPEN}
	confetti
	tier="supporter"
	rows={SUPPORTER_ADDS}
>
	{#snippet standing()}
		{#if payment === 'confirmed'}
			<span class={TAG}>Your plan</span>
		{:else if payment === 'waiting'}
			<p role="status" class="text-fg-muted text-sm"><Busy>Waiting for Stripe to confirm your payment</Busy></p>
		{:else if payment === 'late'}
			<p role="status" class="text-fg-muted text-sm">Stripe has not confirmed your payment yet. Reload this page in a few minutes.</p>
		{/if}
	{/snippet}
</SupporterDialog>
