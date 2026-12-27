<!--
	An account's plan and the codes it redeems, on the account page (PLAN D87, D88): the tier it is
	on and until when, Stripe's customer portal for an account that has subscribed, and a field for
	a grant code, which counts at once.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { redeemCode } from '../../account/codes';
	import { currentPlan, heldRows, type Plan } from '../../account/plan';
	import { planLine, redeemedLine } from '../../account/plan-line';
	import { type Billing, keptBilling, openPortal, REFUSAL_MESSAGES, readBilling } from '../../billing/supporter';
	import { notify } from '../../notify';
	import type { Supabase } from '../../supabase/types';
	import Busy from '../busy.svelte';
	import { PRICING_PATH } from '../site/site';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';
	import { SETTING_ROW } from './rows';

	let {
		client,
		accountId,
		go = (url: string) => location.assign(url),
	}: {
		client: Supabase;
		accountId: string;
		/** Leaves for Stripe's portal. */
		go?: (url: string) => void;
	} = $props();

	let plan = $state<Plan | undefined>(undefined);
	let billing = $state<Billing | undefined>(undefined);
	let code = $state('');
	let busy = $state(false);
	let opening = $state(false);
	let message = $state<string | undefined>(undefined);
	let portalRefusal = $state<string | undefined>(undefined);
	const planWords = $derived.by(() => {
		if (!plan) return '';
		if (plan.endsAtMs === undefined) return planLine(plan);
		return `${planLine(plan)}. After that, you keep all of your worlds and can still edit them.`;
	});

	async function readPlan() {
		const [rows, read] = await Promise.all([
			heldRows(client),
			readBilling(client, accountId).catch(() => billing),
		]);
		plan = currentPlan(rows, Date.now());
		billing = read;
	}

	onMount(() => {
		billing = keptBilling(accountId);
		void readPlan().catch(() => undefined);
	});

	async function manage() {
		opening = true;
		portalRefusal = undefined;
		const opened = await openPortal();
		if ('url' in opened) {
			go(opened.url);
			return;
		}
		portalRefusal = REFUSAL_MESSAGES[opened.refused];
		opening = false;
	}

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
	<div class="flex flex-col gap-2">
		<div class={SETTING_ROW}>
			<div class="flex flex-col">
				<span class="font-medium">Plan</span>
				<!-- The line keeps its height while the plan is read, so nothing below it moves. -->
				<p class="text-fg-muted min-h-4 text-xs">{planWords}</p>
			</div>
			{#if billing?.customer}
				<Button variant="outline" size="sm" disabled={opening} onclick={() => void manage()}>
					{#if opening}<Busy>Opening billing</Busy>{:else}Manage billing{/if}
				</Button>
			{:else}
				<Button variant="outline" size="sm" href={PRICING_PATH}>See pricing</Button>
			{/if}
		</div>
		{#if portalRefusal}<p role="alert" class="text-danger-text text-sm">{portalRefusal}</p>{/if}
	</div>
	<form class="flex max-w-md flex-col gap-2" onsubmit={redeem}>
		<label for="redeem-code" class="font-medium">Redeem a code</label>
		<div class="flex gap-2">
			<Input id="redeem-code" bind:value={code} required autocomplete="off" spellcheck="false" />
			<Button type="submit" variant="outline" disabled={busy}>
				{#if busy}<Busy>Redeeming</Busy>{:else}Redeem{/if}
			</Button>
		</div>
		{#if message}<p role="alert" class="text-danger-text text-sm">{message}</p>{/if}
	</form>
</div>
