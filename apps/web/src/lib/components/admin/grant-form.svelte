<!--
	Granting one account Supporter (PLAN D88) for a number of days or with no end date, with the
	reason, which the audit log keeps before the grant is written.
-->
<script lang="ts">
	import { TIER_LABELS } from '../../account/plan';
	import { GRANT_FORM, GRANT_MAX_DAYS, GRANTED_TIER, REASON_MAX_LENGTH } from '../../admin/forms';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';

	let { message }: { message?: string } = $props();

	const NOTE = 'text-fg-muted text-xs';
</script>

<form method="POST" action="?/grant" class="flex max-w-md flex-col gap-4" aria-labelledby="grant-tier">
	<h4 id="grant-tier" class="font-semibold">Grant {TIER_LABELS[GRANTED_TIER]}</h4>
	<div class="flex flex-col gap-1">
		<label for="grant-days" class="font-medium">Days</label>
		<Input
			id="grant-days"
			type="number"
			name={GRANT_FORM.days}
			min={1}
			max={GRANT_MAX_DAYS}
			aria-describedby="grant-days-note"
			class="max-w-40"
		/>
		<span id="grant-days-note" class={NOTE}>Optional. If left blank, the grant has no end date.</span>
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
