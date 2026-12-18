<!--
	What an account holds beyond the free tier (PLAN D48): each row with where it came from and how
	long it runs. A grant still running is ended from here, as a refund ends a purchase.
-->
<script lang="ts">
	import { END_FORM, FOUNDER_PRODUCT, GRANT_LABELS } from '../../admin/forms';
	import type { HeldEntitlement } from '../../server/admin/accounts';
	import ReasonAction from './reason-action.svelte';

	let {
		entitlements,
		nowMs,
		message,
	}: { entitlements: readonly HeldEntitlement[]; nowMs: number; message?: string } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const SOURCES: Record<HeldEntitlement['source'], string> = {
		grant: 'Granted',
		purchase: 'Purchased',
		promo: 'Redeemed code',
	};
	const TAG = 'text-fg-muted rounded-full border px-2 text-xs leading-5 whitespace-nowrap';

	const nameOf = (held: HeldEntitlement) =>
		held.product === FOUNDER_PRODUCT
			? GRANT_LABELS.founder
			: held.tier
				? GRANT_LABELS[held.tier]
				: 'Custom grants';
	const dateOf = (iso: string) => DATE.format(new Date(iso));
	const ended = (held: HeldEntitlement) => held.endsAt !== null && Date.parse(held.endsAt) <= nowMs;
	const running = (held: HeldEntitlement) => Date.parse(held.startsAt) <= nowMs && !ended(held);
	const span = (held: HeldEntitlement) =>
		held.endsAt === null
			? `Since ${dateOf(held.startsAt)}, with no end date`
			: `${dateOf(held.startsAt)} to ${dateOf(held.endsAt)}`;
</script>

{#if entitlements.length === 0}
	<p class="text-fg-muted">No grants, codes or purchases.</p>
{:else}
	<ul class="flex flex-col divide-y" aria-label="Entitlements">
		{#each entitlements as held (held.id)}
			<li class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-3 first:pt-0 last:pb-0">
				<div class="flex flex-col gap-1">
					<p class="flex flex-wrap items-center gap-2">
						<span class="font-medium">{nameOf(held)}</span>
						<span class={TAG}>{SOURCES[held.source]}</span>
						{#if ended(held)}<span class={TAG}>Ended</span>{/if}
					</p>
					<p class="text-fg-muted text-xs">{span(held)}</p>
					{#if held.reason}<p class="text-fg-muted text-xs">{held.reason}</p>{/if}
				</div>
				{#if held.source === 'grant' && running(held)}
					<ReasonAction
						label="End grant"
						title="End {nameOf(held)}"
						says="The grant ends now. The account keeps what its other grants, codes and purchases give it."
						action="?/end"
						fields={{ [END_FORM.entitlement]: held.id }}
						reasonName={END_FORM.reason}
						destructive
					/>
				{/if}
			</li>
		{/each}
	</ul>
{/if}
{#if message}
	<p role="alert" class="text-danger-text text-sm">{message}</p>
{/if}
