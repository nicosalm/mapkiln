<!--
	The batches of grant codes made (PLAN D88), the newest first, each with its tier, how long it
	lasts, until when it can be redeemed and how many of its codes are; and one batch's codes not yet
	redeemed, one per line, to copy and hand out.
-->
<script lang="ts">
	import { GRANT_LABELS } from '../../admin/forms';
	import type { CodeBatch } from '../../server/admin/codes';
	import { Textarea } from '../ui/textarea/index.js';

	let {
		batches,
		shown,
		hrefOf,
	}: {
		batches: readonly CodeBatch[];
		/** The batch whose codes are shown, and its codes. */
		shown?: { batch: string; codes: readonly { code: string; redeemed: boolean }[] };
		/** The address that shows a batch's codes, on the page of batches open. */
		hrefOf: (batch: string) => string;
	} = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
	const NOTE = 'text-fg-muted text-sm';
	const lasts = (batch: CodeBatch) => `${GRANT_LABELS[batch.tier]} ${batch.days === null ? 'with no end date' : `for ${batch.days.toLocaleString('en-US')} days`}`;
	const waiting = $derived(shown?.codes.filter((code) => !code.redeemed).map((code) => code.code) ?? []);
</script>

<div class="flex flex-col gap-8">
	{#if shown}
		<section aria-labelledby="batch-codes" class="flex max-w-md flex-col gap-2">
			<h3 id="batch-codes" class="font-semibold">{shown.batch}</h3>
			{#if waiting.length > 0}
				<label for="codes-waiting" class={NOTE}>
					{waiting.length === 1 ? '1 code' : `${waiting.length.toLocaleString('en-US')} codes`} not yet redeemed, one per line
				</label>
				<Textarea id="codes-waiting" readonly value={waiting.join('\n')} class="font-medium tracking-wide" onfocus={(event) => event.currentTarget.select()} />
			{:else}
				<p class={NOTE}>Every code in this batch is redeemed.</p>
			{/if}
		</section>
	{/if}

	{#if batches.length === 0}
		<p class="text-fg-muted">No batches yet.</p>
	{:else}
		<ul class="flex flex-col divide-y rounded-md border" aria-label="Batches">
			{#each batches as batch (batch.batch)}
				<li class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-3">
					<a href={hrefOf(batch.batch)} class="font-medium underline underline-offset-2">{batch.batch}</a>
					<span class="text-fg-muted flex flex-wrap gap-x-4 text-sm">
						<span>{lasts(batch)}</span>
						{#if batch.expiresAt}<span>Redeemable until {DATE.format(new Date(batch.expiresAt))}</span>{/if}
						<span>{batch.redeemed.toLocaleString('en-US')} of {batch.made.toLocaleString('en-US')} redeemed</span>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>
