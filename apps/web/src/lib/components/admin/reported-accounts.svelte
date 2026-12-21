<!--
	The accounts reported and not yet reviewed (PLAN D130), each with its reports: why, the note and
	when. Staff open the account to act on it (its photo taken down, the account suspended) or
	dismiss the reports, with a reason the audit log keeps.
-->
<script lang="ts">
	import { UNNAMED_USER } from '../../account/initials';
	import { photoUrl } from '../../account/photo';
	import { REPORTS_FORM } from '../../admin/forms';
	import { ACCOUNT_REASONS } from '../../reports/reports';
	import type { ReportedAccount } from '../../server/admin/flags';
	import Avatar from '../account/avatar.svelte';
	import ReasonAction from './reason-action.svelte';

	let { accounts }: { accounts: readonly ReportedAccount[] } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	/** A report's parts, named on the left and given on the right, as a flagged world's are. */
	const DETAILS = 'grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 [&_dd]:text-fg-muted';
</script>

{#if accounts.length === 0}
	<p class="text-fg-muted">No accounts are waiting for review.</p>
{:else}
	<ul class="flex flex-col divide-y" aria-label="Reported accounts">
		{#each accounts as account (account.id)}
			<li class="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
				<div class="flex items-center gap-3">
					<Avatar id={account.id} photo={account.photo ? photoUrl(account.photo) : undefined} tooltip={false} />
					<a href="/admin/accounts/{account.id}" class="flex min-w-0 flex-1 flex-col hover:underline">
						<span class="truncate font-medium">{account.displayName ?? UNNAMED_USER}</span>
						<span class="text-fg-muted text-xs">@{account.username}</span>
					</a>
					<ReasonAction
						label="Dismiss reports"
						title="Dismiss the reports of @{account.username}"
						says="Closes these reports. Nothing changes on the account."
						action="?/dismissAccount"
						fields={{ [REPORTS_FORM.account]: account.id }}
					/>
				</div>
				<ul class="flex flex-col gap-3" aria-label="Reports of @{account.username}">
					{#each account.reports as report, i (i)}
						<li class="text-sm">
							<dl class={DETAILS}>
								<dt>Reason</dt>
								<dd>{ACCOUNT_REASONS[report.kind].label}</dd>
								<dt>Sent</dt>
								<dd>{DATE.format(new Date(report.createdAt))}</dd>
								{#if report.note}
									<dt>Note</dt>
									<dd class="break-words">{report.note}</dd>
								{/if}
							</dl>
						</li>
					{/each}
				</ul>
			</li>
		{/each}
	</ul>
{/if}
