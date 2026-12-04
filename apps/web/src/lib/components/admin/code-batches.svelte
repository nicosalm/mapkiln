<!--
	Grant codes in the admin area (PLAN D88): a batch made at once, for what it is for, with an
	optional prefix, its tier for some days or for good, and perhaps a last day to redeem it; then
	the batches, each with how many of its codes are redeemed, and one batch's codes to hand out.
-->
<script lang="ts">
	import {
		BATCH_MAX_LENGTH,
		BATCH_PARAM,
		CODE_FORM,
		CODE_TIERS,
		CODES_PER_BATCH_MAX,
		GRANT_LABELS,
		GRANT_MAX_DAYS,
		PREFIX_MAX_LENGTH,
	} from '../../admin/forms';
	import type { CodeBatch } from '../../server/admin/codes';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';
	import { Textarea } from '../ui/textarea/index.js';

	let {
		batches,
		shown,
		message,
	}: {
		batches: readonly CodeBatch[];
		/** The batch whose codes are shown, and its codes. */
		shown?: { batch: string; codes: readonly { code: string; redeemed: boolean }[] };
		message?: string;
	} = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
	const LABEL = 'font-medium';
	const NOTE = 'text-fg-muted text-sm';
	const lasts = (batch: CodeBatch) => (batch.days === null ? 'for good' : `${batch.days} days`);
	const waiting = $derived(shown?.codes.filter((code) => !code.redeemed).map((code) => code.code) ?? []);
	const batchHref = (batch: string) => `?${new URLSearchParams({ [BATCH_PARAM]: batch })}`;
</script>

<div class="flex flex-col gap-12">
	<form method="POST" action="?/make" class="flex max-w-md flex-col gap-4" aria-labelledby="make-batch">
		<h3 id="make-batch" class="font-semibold">Make a batch</h3>
		<div class="flex flex-col gap-1">
			<label for="code-batch" class={LABEL}>What it is for</label>
			<Input id="code-batch" name={CODE_FORM.batch} required maxlength={BATCH_MAX_LENGTH} placeholder="Testers, a school" />
		</div>
		<div class="flex flex-col gap-1">
			<label for="code-prefix" class={LABEL}>Prefix</label>
			<Input id="code-prefix" name={CODE_FORM.prefix} maxlength={PREFIX_MAX_LENGTH} pattern="[A-Za-z0-9]*" aria-describedby="code-prefix-note" class="max-w-40" />
			<span id="code-prefix-note" class={NOTE}>Letters and digits, before the random part. Leave empty for none.</span>
		</div>
		<fieldset class="flex flex-col gap-2">
			<legend class={LABEL}>Tier</legend>
			{#each CODE_TIERS as tier, index (tier)}
				<label class="flex items-center gap-2">
					<input type="radio" name={CODE_FORM.tier} value={tier} checked={index === 0} class="accent-primary size-4" />
					{GRANT_LABELS[tier]}
				</label>
			{/each}
		</fieldset>
		<div class="flex flex-col gap-1">
			<label for="code-days" class={LABEL}>Days</label>
			<Input id="code-days" type="number" name={CODE_FORM.days} min={1} max={GRANT_MAX_DAYS} aria-describedby="code-days-note" class="max-w-40" />
			<span id="code-days-note" class={NOTE}>From redeeming. Leave empty for good.</span>
		</div>
		<div class="flex flex-col gap-1">
			<label for="code-expires" class={LABEL}>Last day to redeem</label>
			<Input id="code-expires" type="date" name={CODE_FORM.expires} aria-describedby="code-expires-note" class="max-w-48" />
			<span id="code-expires-note" class={NOTE}>Leave empty for no last day.</span>
		</div>
		<div class="flex flex-col gap-1">
			<label for="code-count" class={LABEL}>How many</label>
			<Input id="code-count" type="number" name={CODE_FORM.count} required min={1} max={CODES_PER_BATCH_MAX} value="10" class="max-w-40" />
		</div>
		{#if message}<p role="alert" class="text-danger-text text-sm">{message}</p>{/if}
		<Button type="submit" class="self-start">Make</Button>
	</form>

	{#if shown}
		<section aria-labelledby="batch-codes" class="flex max-w-md flex-col gap-2">
			<h3 id="batch-codes" class="font-semibold">{shown.batch}</h3>
			<label for="codes-waiting" class={NOTE}>
				{waiting.length === 1 ? '1 code' : `${waiting.length} codes`} not yet redeemed, one to a line
			</label>
			<Textarea id="codes-waiting" readonly value={waiting.join('\n')} class="font-medium tracking-wide" onfocus={(event) => event.currentTarget.select()} />
		</section>
	{/if}

	{#if batches.length === 0}
		<p class="text-fg-muted">No codes are made yet.</p>
	{:else}
		<ul class="flex flex-col divide-y rounded-md border" aria-label="Batches">
			{#each batches as batch (batch.batch)}
				<li class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-3">
					<a href={batchHref(batch.batch)} class="font-medium underline underline-offset-2">{batch.batch}</a>
					<span class="text-fg-muted flex flex-wrap gap-x-4 text-sm">
						<span>{GRANT_LABELS[batch.tier]} {lasts(batch)}</span>
						{#if batch.expiresAt}<span>Redeems until {DATE.format(new Date(batch.expiresAt))}</span>{/if}
						<span>{batch.redeemed} of {batch.made} redeemed</span>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>
