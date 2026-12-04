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

	let { client }: { client: SupabaseClient } = $props();

	let plan = $state<Plan | undefined>(undefined);
	let code = $state('');
	let busy = $state(false);
	let message = $state<string | undefined>(undefined);

	async function readPlan() {
		plan = currentPlan(await heldRows(client), Date.now());
	}

	onMount(() => {
		void readPlan().catch(() => undefined);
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
	<form class="flex max-w-md flex-col gap-2" onsubmit={redeem}>
		<label for="redeem-code" class="font-medium">Redeem a code</label>
		<div class="flex gap-2">
			<Input id="redeem-code" bind:value={code} required autocomplete="off" spellcheck="false" />
			<Button type="submit" variant="outline" disabled={busy || !code.trim()}>Redeem</Button>
		</div>
		{#if message}<p role="alert" class="text-danger-text text-sm">{message}</p>{/if}
	</form>
</div>
