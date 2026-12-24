<!--
	The batches of grant codes made (PLAN D88), the newest first, each with its tier, how long it
	lasts, until when it can be redeemed and how many of its uses are; and one batch's codes that
	can still be redeemed, one per line, to copy and hand out, with the batch's deletion and who
	redeemed it.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { TIER_LABELS } from '../../account/plan';
	import { BATCH_PARAM, DELETE_CODES_FORM } from '../../admin/forms';
	import type { BatchCode, CodeBatch } from '../../server/admin/codes';
	import { Textarea } from '../ui/textarea/index.js';
	import ReasonAction from './reason-action.svelte';

	let {
		batches,
		shown,
		hrefOf,
		redeemedBy,
	}: {
		batches: readonly CodeBatch[];
		/** The batch whose codes are shown, and its codes. */
		shown?: { batch: string; codes: readonly BatchCode[] };
		/** The address that shows a batch's codes, on the page of batches open. */
		hrefOf: (batch: string) => string;
		/** Who redeemed the batch shown, under its codes. */
		redeemedBy?: Snippet;
	} = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
	const NOTE = 'text-fg-muted text-xs';
	const number = (count: number) => count.toLocaleString('en-US');
	const counted = (count: number) => (count === 1 ? '1 code' : `${number(count)} codes`);
	const lasts = (batch: CodeBatch) => `${TIER_LABELS[batch.tier]}, ${batch.days === null ? 'with no end date' : `for ${number(batch.days)} days`}`;

	const codes = $derived(shown?.codes ?? []);
	const waiting = $derived(codes.filter((code) => code.redeemable));
	const usesLeft = $derived(waiting.reduce((left, code) => left + code.maxUses - code.uses, 0));
	const manyUses = $derived(codes.some((code) => code.maxUses > 1));
	const unredeemed = $derived(codes.filter((code) => code.uses === 0).length);
	/** Codes deleting the batch would end rather than delete: redeemed, with uses left. */
	const ending = $derived(waiting.filter((code) => code.uses > 0).length);
	const deletable = $derived(unredeemed > 0 || ending > 0);
	/** The form's address keeps the batch open, so the page answers with what is left of it. */
	const deleteAction = $derived(shown ? `?${new URLSearchParams({ [BATCH_PARAM]: shown.batch })}&/delete` : '');
	const deleteSays = $derived(
		unredeemed === codes.length
			? `Deletes the batch and its ${counted(codes.length)}.`
			: [
					unredeemed > 0 ? `Deletes the ${counted(unredeemed)} not yet redeemed.` : '',
					ending > 0 ? `${counted(ending)} with uses left can no longer be redeemed.` : '',
					'The batch stays listed with its redeemed codes, and the accounts that redeemed them keep the plan.',
				]
					.filter(Boolean)
					.join(' '),
	);
</script>

<div class="flex flex-col gap-8">
	{#if shown}
		<section aria-labelledby="batch-codes" class="flex flex-col gap-6">
			<div class="flex max-w-md flex-col gap-2">
			<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
				<h3 id="batch-codes" class="font-semibold">{shown.batch}</h3>
				{#if deletable}
					<ReasonAction
						label="Delete batch"
						title="Delete “{shown.batch}”"
						says={deleteSays}
						action={deleteAction}
						fields={{ [DELETE_CODES_FORM.batch]: shown.batch }}
						reasonName={DELETE_CODES_FORM.reason}
						destructive
					/>
				{/if}
			</div>
			{#if waiting.length > 0}
				<label for="codes-waiting" class={NOTE}>
					{counted(waiting.length)} {manyUses ? 'with uses left' : 'not yet redeemed'}, one per line
				</label>
				<Textarea id="codes-waiting" readonly value={waiting.map((code) => code.code).join('\n')} aria-describedby={manyUses ? 'codes-left' : undefined} class="font-medium tracking-wide" onfocus={(event) => event.currentTarget.select()} />
				{#if manyUses}<p id="codes-left" class={NOTE}>{number(usesLeft)} uses left.</p>{/if}
			{:else if codes.every((code) => code.uses === code.maxUses)}
				<p class={NOTE}>Every code in this batch is redeemed.</p>
			{:else}
				<p class={NOTE}>No code in this batch can still be redeemed.</p>
			{/if}
			</div>
			{@render redeemedBy?.()}
		</section>
	{/if}

	{#if batches.length === 0}
		<p class="text-fg-muted">No batches yet.</p>
	{:else}
		<ul class="flex flex-col divide-y" aria-label="Batches">
			{#each batches as batch (batch.batch)}
				<li class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 first:pt-0 last:pb-0">
					<a href={hrefOf(batch.batch)} class="font-medium underline underline-offset-2">{batch.batch}</a>
					<span class="text-fg-muted flex flex-wrap gap-x-4 text-xs">
						<span>{lasts(batch)}</span>
						{#if batch.usesEach > 1}<span>{number(batch.usesEach)} uses per code</span>{/if}
						{#if batch.expiresAt}<span>Redeemable until {DATE.format(new Date(batch.expiresAt))}</span>{/if}
						<span>{number(batch.redeemed)} of {number(batch.uses)} redeemed</span>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>
