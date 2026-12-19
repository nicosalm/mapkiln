<!--
	Granting one account a tier (PLAN D88): Regular or Ultimate for a number of days or with no end
	date, or the founder lifetime, with the reason, which the audit log keeps before the grant is
	written.
-->
<script lang="ts">
	import {
		GRANT_FORM,
		GRANT_LABELS,
		GRANT_MAX_DAYS,
		GRANTABLE,
		type Grantable,
		REASON_MAX_LENGTH,
	} from '../../admin/forms';
	import { RADIO } from '../../styles/surfaces.js';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';

	let { message }: { message?: string } = $props();

	let what = $state<Grantable>('regular');
	const lifetime = $derived(what === 'founder');
	const NOTE = 'text-fg-muted text-xs';
</script>

<form method="POST" action="?/grant" class="flex max-w-md flex-col gap-4" aria-labelledby="grant-tier">
	<h4 id="grant-tier" class="font-semibold">Grant a tier</h4>
	<fieldset class="flex flex-col gap-2">
		<legend class="sr-only">What to grant</legend>
		{#each GRANTABLE as option (option)}
			<label class="flex cursor-pointer items-center gap-2">
				<input type="radio" name={GRANT_FORM.what} value={option} bind:group={what} class={RADIO} />
				{GRANT_LABELS[option]}
			</label>
		{/each}
	</fieldset>
	<div class="flex flex-col gap-1">
		<label for="grant-days" class="font-medium">Days</label>
		<Input
			id="grant-days"
			type="number"
			name={GRANT_FORM.days}
			min={1}
			max={GRANT_MAX_DAYS}
			disabled={lifetime}
			aria-describedby="grant-days-note"
			class="max-w-40"
		/>
		<span id="grant-days-note" class={NOTE}>
			{lifetime ? 'The founder lifetime has no end date.' : 'Optional. If left blank, the grant has no end date.'}
		</span>
	</div>
	<div class="flex flex-col gap-1">
		<label for="grant-reason" class="font-medium">Reason</label>
		<Input id="grant-reason" name={GRANT_FORM.reason} required maxlength={REASON_MAX_LENGTH} aria-describedby="grant-reason-note" />
		<span id="grant-reason-note" class={NOTE}>Recorded in the audit log before the grant is written.</span>
	</div>
	{#if message}
		<p role="alert" class="text-danger-text text-sm">{message}</p>
	{/if}
	<Button type="submit" class="self-start">Grant</Button>
</form>
