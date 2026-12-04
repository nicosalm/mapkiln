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
	<p class="text-fg-muted">You cannot suspend or delete your own account here. Delete it from your account settings.</p>
{:else}
	<div class="flex flex-col gap-8">
		<form
			method="POST"
			action={suspendedAt ? '?/unsuspend' : '?/suspend'}
			class="flex max-w-md flex-col gap-2"
			aria-labelledby="suspension"
		>
			<h4 id="suspension" class="font-semibold">
				{suspendedAt ? `Suspended since ${DATE.format(new Date(suspendedAt))}` : 'Suspend'}
			</h4>
			<p class="text-fg-muted text-xs">
				{suspendedAt
					? 'The account cannot sign in until the suspension ends.'
					: 'A suspended account cannot sign in. Sessions it already has open end within an hour. Its worlds leave the gallery.'}
			</p>
			<label for="suspension-reason" class="font-medium">Reason</label>
			<div class="flex gap-2">
				<Input id="suspension-reason" name={STANDING_FORM.reason} required maxlength={REASON_MAX_LENGTH} />
				<Button type="submit" variant="outline">{suspendedAt ? 'End suspension' : 'Suspend'}</Button>
			</div>
		</form>

		<form method="POST" action="?/delete" class="flex max-w-md flex-col gap-2" aria-labelledby="deletion">
			<h4 id="deletion" class="font-semibold">Delete</h4>
			<p class="text-fg-muted text-xs">
				Permanently deletes the account and the worlds it owns. Worlds owned by other accounts are not affected.
			</p>
			{#if email}
				<label for="deletion-reason" class="font-medium">Reason</label>
				<Input id="deletion-reason" name={STANDING_FORM.reason} required maxlength={REASON_MAX_LENGTH} />
				<label for="deletion-confirm" class="font-medium">Type <span class="break-all">{email}</span> to confirm</label>
				<Input id="deletion-confirm" name={STANDING_FORM.confirm} required autocomplete="off" />
				<Button type="submit" variant="destructive" class="self-start">Delete account</Button>
			{:else}
				<p class="text-fg-muted text-xs">This account has no email address to confirm with, so it cannot be deleted here.</p>
			{/if}
		</form>

		{#if message}
			<p role="alert" class="text-danger-text text-sm">{message}</p>
		{/if}
	</div>
{/if}
