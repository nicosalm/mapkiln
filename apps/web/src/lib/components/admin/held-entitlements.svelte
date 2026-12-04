<!--
	What an account holds beyond the free tier (PLAN D48): each row with where it came from and how
	long it runs. A grant still running ends from here, with the reason, as a refund ends a purchase.
-->
<script lang="ts">
	import { END_FORM, FOUNDER_PRODUCT, GRANT_LABELS, REASON_MAX_LENGTH } from '../../admin/forms';
	import type { HeldEntitlement } from '../../server/admin/accounts';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';

	let {
		entitlements,
		nowMs,
		message,
	}: { entitlements: readonly HeldEntitlement[]; nowMs: number; message?: string } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const SOURCES: Record<HeldEntitlement['source'], string> = {
		grant: 'Granted',
		purchase: 'Bought',
		promo: 'From a code',
	};
	const TAG = 'text-fg-muted rounded-full border px-2 text-xs leading-5 whitespace-nowrap';

	const nameOf = (held: HeldEntitlement) =>
		held.product === FOUNDER_PRODUCT
			? GRANT_LABELS.founder
			: held.tier
				? GRANT_LABELS[held.tier]
				: 'Grants of its own';
	const dateOf = (iso: string) => DATE.format(new Date(iso));
	const ended = (held: HeldEntitlement) => held.endsAt !== null && Date.parse(held.endsAt) <= nowMs;
	const running = (held: HeldEntitlement) => Date.parse(held.startsAt) <= nowMs && !ended(held);
	const span = (held: HeldEntitlement) => {
		const from = `From ${dateOf(held.startsAt)}`;
		if (held.endsAt === null) return `${from}, for good`;
		return `${from}, ${ended(held) ? 'ended' : 'until'} ${dateOf(held.endsAt)}`;
	};
</script>

{#if entitlements.length === 0}
	<p class="text-fg-muted">Holds nothing beyond the free tier.</p>
{:else}
	<ul class="flex flex-col divide-y rounded-md border" aria-label="Held">
		{#each entitlements as held (held.id)}
			<li class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 py-3">
				<div class="flex flex-col gap-1">
					<p class="flex flex-wrap items-center gap-2">
						<span class="font-medium">{nameOf(held)}</span>
						<span class={TAG}>{SOURCES[held.source]}</span>
						{#if ended(held)}<span class={TAG}>Ended</span>{/if}
					</p>
					<p class="text-fg-muted text-sm">{span(held)}</p>
					{#if held.reason}<p class="text-fg-muted text-sm">{held.reason}</p>{/if}
				</div>
				{#if held.source === 'grant' && running(held)}
					<form method="POST" action="?/end" class="flex items-center gap-2">
						<input type="hidden" name={END_FORM.entitlement} value={held.id} />
						<label for="end-{held.id}" class="sr-only">Why end {nameOf(held)}</label>
						<Input id="end-{held.id}" name={END_FORM.reason} required maxlength={REASON_MAX_LENGTH} placeholder="Why end it" class="w-48" />
						<Button type="submit" variant="outline">End</Button>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
{/if}
{#if message}
	<p role="alert" class="text-danger-text text-sm">{message}</p>
{/if}
