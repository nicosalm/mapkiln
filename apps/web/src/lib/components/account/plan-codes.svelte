<!--
	An account's plan and the codes it redeems, on the account page (PLAN D87, D88): the tier it is
	on and until when, and a field for a grant code, which counts at once.
-->
<script lang="ts">
	import type { SupabaseClient } from '@supabase/supabase-js';
	import { onMount } from 'svelte';
	import { redeemCode } from '../../account/codes';
	import { currentPlan, heldRows, type Plan } from '../../account/plan';
	import { planLine, redeemedLine } from '../../account/plan-line';
	import { notify } from '../../notify';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';

	let {
		client,
		awaitFounder = false,
		onfounder,
	}: {
		client: SupabaseClient;
		/** Back from Stripe's checkout: the plan is read again until the purchase shows in it. */
		awaitFounder?: boolean;
		onfounder?: () => void;
	} = $props();

	/** How often the plan is read again while a purchase is awaited, and for how long at most. */
	const AWAIT_EVERY_MS = 2_000;
	const AWAIT_FOR_MS = 60_000;
	let awaiting = $state<'waiting' | 'late' | undefined>(undefined);

	let plan = $state<Plan | undefined>(undefined);
	let code = $state('');
	let busy = $state(false);
	let message = $state<string | undefined>(undefined);

	async function readPlan() {
		plan = currentPlan(await heldRows(client), Date.now());
	}

	onMount(() => {
		void readPlan().catch(() => undefined);
		if (!awaitFounder) return;
		awaiting = 'waiting';
		const startedMs = Date.now();
		const timer = setInterval(() => {
			void readPlan()
				.catch(() => undefined)
				.then(() => {
					if (plan?.founder) {
						clearInterval(timer);
						awaiting = undefined;
						onfounder?.();
					} else if (Date.now() - startedMs > AWAIT_FOR_MS) {
						clearInterval(timer);
						awaiting = 'late';
					}
				});
		}, AWAIT_EVERY_MS);
		return () => clearInterval(timer);
	});

	async function redeem(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		message = undefined;
		const result = await redeemCode(code);
		busy = false;
		if ('message' in result) {
			message = result.message;
			return;
		}
		code = '';
		notify.success(`Code redeemed: ${redeemedLine(result)}`);
		await readPlan().catch(() => undefined);
	}
</script>

<div class="flex flex-col gap-6">
	<dl class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-8 gap-y-2">
		<dt class="text-fg-muted">Plan</dt>
		<dd>{plan ? planLine(plan) : ''}</dd>
	</dl>
	{#if awaiting === 'waiting'}
		<p role="status" class="text-fg-muted">Payment received. The founder lifetime shows here once Stripe confirms it.</p>
	{:else if awaiting === 'late'}
		<p role="status" class="text-fg-muted">Stripe has not confirmed the payment yet. Reload this page in a few minutes.</p>
	{/if}
	<form class="flex max-w-md flex-col gap-2" onsubmit={redeem}>
		<label for="redeem-code" class="font-medium">Redeem a code</label>
		<div class="flex gap-2">
			<Input id="redeem-code" bind:value={code} required autocomplete="off" spellcheck="false" />
			<Button type="submit" variant="outline" disabled={busy || !code.trim()}>Redeem</Button>
		</div>
		{#if message}<p role="alert" class="text-danger-text text-sm">{message}</p>{/if}
	</form>
</div>
