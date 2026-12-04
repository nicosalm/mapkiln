<!--
	An account's standing in the admin area (PLAN D46): suspended, so it cannot sign in, or that
	ended; or deleted with the worlds it owns, confirmed by typing its email. Each with the reason,
	which the audit log keeps before it runs. An admin's own account is left to its account page.
-->
<script lang="ts">
	import { REASON_MAX_LENGTH, STANDING_FORM } from '../../admin/forms';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';

	let {
		email,
		suspendedAt,
		self,
		message,
	}: { email: string | null; suspendedAt: string | null; self: boolean; message?: string } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
</script>

{#if self}
	<p class="text-fg-muted">This is your own account. Its standing changes from your account page.</p>
{:else}
	<div class="flex flex-col gap-8">
		<form
			method="POST"
			action={suspendedAt ? '?/unsuspend' : '?/suspend'}
			class="flex max-w-md flex-col gap-2"
			aria-labelledby="suspension"
		>
			<h3 id="suspension" class="font-semibold">
				{suspendedAt ? `Suspended since ${DATE.format(new Date(suspendedAt))}` : 'Suspend'}
			</h3>
			<p class="text-fg-muted text-sm">
				{suspendedAt
					? 'It cannot sign in until the suspension ends.'
					: 'A suspended account cannot sign in, and a session it has open ends within the hour.'}
			</p>
			<label for="suspension-reason" class="font-medium">Reason</label>
			<div class="flex gap-2">
				<Input id="suspension-reason" name={STANDING_FORM.reason} required maxlength={REASON_MAX_LENGTH} />
				<Button type="submit" variant="outline">{suspendedAt ? 'End the suspension' : 'Suspend'}</Button>
			</div>
		</form>

		<form method="POST" action="?/delete" class="flex max-w-md flex-col gap-2" aria-labelledby="deletion">
			<h3 id="deletion" class="font-semibold">Delete</h3>
			<p class="text-fg-muted text-sm">
				Deletes the account and the worlds it owns, for good, and leaves the worlds it was in to their owners.
			</p>
			{#if email}
				<label for="deletion-reason" class="font-medium">Reason</label>
				<Input id="deletion-reason" name={STANDING_FORM.reason} required maxlength={REASON_MAX_LENGTH} />
				<label for="deletion-confirm" class="font-medium break-all">Type {email} to confirm</label>
				<Input id="deletion-confirm" name={STANDING_FORM.confirm} required autocomplete="off" />
				<Button type="submit" variant="destructive" class="self-start">Delete account</Button>
			{:else}
				<p class="text-fg-muted text-sm">An account with no email cannot be confirmed for deletion here.</p>
			{/if}
		</form>

		{#if message}
			<p role="alert" class="text-danger-text text-sm">{message}</p>
		{/if}
	</div>
{/if}
