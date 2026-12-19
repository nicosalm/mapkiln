<!--
	Making a batch of grant codes in the admin area (PLAN D88): its name, an optional prefix, the
	tier, how many days it lasts once redeemed, the last day to redeem it, and how many codes.
-->
<script lang="ts">
	import {
		BATCH_MAX_LENGTH,
		CODE_FORM,
		CODE_TIERS,
		CODES_PER_BATCH_MAX,
		GRANT_LABELS,
		GRANT_MAX_DAYS,
		PREFIX_MAX_LENGTH,
	} from '../../admin/forms';
	import { RADIO } from '../../styles/surfaces.js';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';

	let { labelledBy, message }: { labelledBy: string; message?: string } = $props();

	/** The codes a batch makes unless the admin asks for another number. */
	const DEFAULT_COUNT = 10;
	const LABEL = 'font-medium';
	const NOTE = 'text-fg-muted text-xs';
</script>

<form method="POST" action="?/make" class="flex max-w-md flex-col gap-4" aria-labelledby={labelledBy}>
	<div class="flex flex-col gap-1">
		<label for="code-batch" class={LABEL}>Batch name</label>
		<Input id="code-batch" name={CODE_FORM.batch} required maxlength={BATCH_MAX_LENGTH} placeholder="Spring testers" />
	</div>
	<div class="flex flex-col gap-1">
		<label for="code-prefix" class={LABEL}>Prefix</label>
		<Input id="code-prefix" name={CODE_FORM.prefix} maxlength={PREFIX_MAX_LENGTH} pattern="[A-Za-z0-9]*" aria-describedby="code-prefix-note" class="max-w-40" />
		<span id="code-prefix-note" class={NOTE}>
			Optional. Up to {PREFIX_MAX_LENGTH} letters or digits that start every code in the batch, as BETA does in BETA-RKBP-5FZJ-MTDZ.
		</span>
	</div>
	<fieldset class="flex flex-col gap-2">
		<legend class={LABEL}>Tier</legend>
		{#each CODE_TIERS as tier, index (tier)}
			<label class="flex cursor-pointer items-center gap-2">
				<input type="radio" name={CODE_FORM.tier} value={tier} checked={index === 0} class={RADIO} />
				{GRANT_LABELS[tier]}
			</label>
		{/each}
	</fieldset>
	<div class="flex flex-col gap-1">
		<label for="code-days" class={LABEL}>Days</label>
		<Input id="code-days" type="number" name={CODE_FORM.days} min={1} max={GRANT_MAX_DAYS} aria-describedby="code-days-note" class="max-w-40" />
		<span id="code-days-note" class={NOTE}>
			Optional. How many days the tier lasts after a code is redeemed. If left blank, it has no end date.
		</span>
	</div>
	<div class="flex flex-col gap-1">
		<label for="code-expires" class={LABEL}>Last day to redeem</label>
		<Input id="code-expires" type="date" name={CODE_FORM.expires} aria-describedby="code-expires-note" class="max-w-48" />
		<span id="code-expires-note" class={NOTE}>
			Optional. The codes cannot be redeemed after the end of this day, UTC. If left blank, they do not expire.
		</span>
	</div>
	<div class="flex flex-col gap-1">
		<label for="code-count" class={LABEL}>Number of codes</label>
		<Input
			id="code-count"
			type="number"
			name={CODE_FORM.count}
			required
			min={1}
			max={CODES_PER_BATCH_MAX}
			value={DEFAULT_COUNT}
			aria-describedby="code-count-note"
			class="max-w-40"
		/>
		<span id="code-count-note" class={NOTE}>Up to {CODES_PER_BATCH_MAX.toLocaleString('en-US')}.</span>
	</div>
	{#if message}<p role="alert" class="text-danger-text text-sm">{message}</p>{/if}
	<Button type="submit" class="self-start">Create batch</Button>
</form>
