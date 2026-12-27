<!--
	What staff may do to a whole account (PLAN D46): suspend it, so it cannot sign in, or end that; or
	delete it with the worlds it owns, confirmed by typing its email. Each asks for the reason, which the
	audit log keeps before it runs. An admin's own account is left to its account settings.
-->
<script lang="ts">
	import { STANDING_FORM } from '../../admin/forms';
	import { Input } from '../ui/input/index.js';
	import ReasonAction from './reason-action.svelte';

	let { email, suspendedAt, self }: { email: string | null; suspendedAt: string | null; self: boolean } = $props();

	const OWN = 'You cannot do this to your own account here.';
	const NO_EMAIL = 'This account has no email address to confirm with, so it cannot be deleted here.';
</script>

<div class="flex flex-wrap gap-2">
	{#if suspendedAt}
		<ReasonAction
			label="End suspension"
			title="End this account’s suspension"
			says="The account can sign in again."
			action="?/unsuspend"
			fields={{}}
			reasonName={STANDING_FORM.reason}
			unavailable={self ? OWN : undefined}
		/>
	{:else}
		<ReasonAction
			label="Suspend"
			title="Suspend this account"
			says="The account cannot sign in. Sessions it already has open end within an hour. Its worlds leave the gallery."
			action="?/suspend"
			fields={{}}
			reasonName={STANDING_FORM.reason}
			unavailable={self ? OWN : undefined}
			destructive
		/>
	{/if}
	<ReasonAction
		label="Delete account"
		title="Delete this account"
		says="Permanently deletes the account and the worlds it owns. Worlds owned by other accounts are not affected."
		action="?/delete"
		fields={{}}
		reasonName={STANDING_FORM.reason}
		unavailable={self ? OWN : email ? undefined : NO_EMAIL}
		destructive
	>
		{#snippet extra()}
			<div class="flex flex-col gap-1.5">
				<label for="deletion-confirm" class="text-sm font-medium">Type <span class="break-all">{email}</span> to confirm</label>
				<Input id="deletion-confirm" name={STANDING_FORM.confirm} required autocomplete="off" />
			</div>
		{/snippet}
	</ReasonAction>
</div>
