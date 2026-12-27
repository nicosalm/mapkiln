<!--
	Granting one account Supporter (PLAN D88) for a number of days or with no end date, with the
	reason, which the audit log keeps before the grant is written.
-->
<script lang="ts">
	import { TIER_LABELS } from '../../account/plan';
	import { GRANT_FORM, GRANT_MAX_DAYS, GRANTED_TIER } from '../../admin/forms';
	import { Input } from '../ui/input/index.js';
	import ReasonAction from './reason-action.svelte';

	const TIER = TIER_LABELS[GRANTED_TIER];
</script>

<ReasonAction
	label="Grant {TIER}"
	title="Grant {TIER} to this account"
	says="Gives the account {TIER} without a subscription."
	action="?/grant"
	fields={{}}
	reasonName={GRANT_FORM.reason}
>
	{#snippet extra()}
		<div class="flex flex-col gap-1.5">
			<label for="grant-days" class="text-sm font-medium">Days</label>
			<Input id="grant-days" type="number" name={GRANT_FORM.days} min={1} max={GRANT_MAX_DAYS} aria-describedby="grant-days-note" class="max-w-40" />
			<span id="grant-days-note" class="text-fg-muted text-sm">Optional. If left blank, the grant has no end date.</span>
		</div>
	{/snippet}
</ReasonAction>
