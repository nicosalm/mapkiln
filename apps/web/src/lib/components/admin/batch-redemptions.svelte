<!--
	Who redeemed a batch's codes (PLAN D88), the newest first: each account's name, username and
	email, leading to its page, with the code it redeemed and when.
-->
<script lang="ts">
	import { UNNAMED_USER } from '../../account/initials';
	import type { Redemption } from '../../server/admin/codes';

	let { redemptions }: { redemptions: readonly Redemption[] } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
</script>

{#if redemptions.length === 0}
	<p class="text-fg-muted">No code in this batch is redeemed yet.</p>
{:else}
	<ul class="flex flex-col divide-y" aria-label="Redemptions">
		{#each redemptions as redemption (`${redemption.accountId} ${redemption.code}`)}
			<li class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 first:pt-0 last:pb-0">
				<a href="/admin/accounts/{redemption.accountId}" class="flex min-w-0 flex-col hover:underline">
					<span class="truncate font-medium">{redemption.name ?? UNNAMED_USER}</span>
					<span class="text-fg-muted truncate text-xs">@{redemption.username}{#if redemption.email}, {redemption.email}{/if}</span>
				</a>
				<span class="text-fg-muted flex flex-wrap gap-x-4 text-xs">
					<span class="tracking-wide">{redemption.code}</span>
					<span>Redeemed {DATE.format(new Date(redemption.redeemedAt))}</span>
				</span>
			</li>
		{/each}
	</ul>
{/if}
