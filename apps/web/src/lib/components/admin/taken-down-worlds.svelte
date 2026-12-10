<!--
	The worlds taken down now, in the admin area (PLAN D92): each with why and when, and for one
	taken down for copyright the strikes that stand against its owner and the owner's counter-notice
	once there is one, to send on to whoever sent the notice. A takedown is lifted with the reason,
	which the audit log keeps; the world stays private until its owner shares it again.
-->
<script lang="ts">
	import { COUNTER_NOTICE_WAIT, STRIKES_TO_CLOSE } from '../../account/limits';
	import { WORLD_FORM } from '../../admin/forms';
	import { addBusinessDays } from '../../copyright/business-days';
	import type { TakenDownWorld } from '../../server/admin/flags';
	import ReasonAction from './reason-action.svelte';

	let { worlds }: { worlds: readonly TakenDownWorld[] } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	/** A day counted in business days, which run in UTC. */
	const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
	const UNNAMED = 'Owner with no name';
	const DETAILS = 'text-fg-muted grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1';
	const LIFT_SAYS = 'Its owner can share it again. It stays private until they do.';
	const LIFT_STRIKE_SAYS = `${LIFT_SAYS} It no longer counts as a strike: if the account was closed for its strikes, end its suspension from its page.`;

	const liftedOn = (counteredAt: string, businessDays: number) =>
		DAY.format(addBusinessDays(Date.parse(counteredAt), businessDays));
</script>

{#if worlds.length === 0}
	<p class="text-fg-muted">No worlds are taken down.</p>
{:else}
	<ul class="flex flex-col divide-y" aria-label="Worlds taken down">
		{#each worlds as world (world.id)}
			<li class="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
				<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
					<span class="font-medium">{world.name}</span>
					<span class="text-fg-muted flex flex-wrap gap-x-4 text-xs">
						<a href="/admin/accounts/{world.ownerId}" class="underline underline-offset-2">{world.ownerName ?? UNNAMED}</a>
						{#if world.takenAt}<span>Taken down {DATE.format(new Date(world.takenAt))}</span>{/if}
						{#if world.kind === 'copyright'}
							<span>For copyright: the owner has {world.strikes ?? 0} of {STRIKES_TO_CLOSE} strikes</span>
						{/if}
					</span>
				</div>
				<p><span class="text-fg-muted">Reason:</span> {world.reason}</p>
				{#if world.counter && world.counteredAt}
					<div class="flex flex-col gap-1">
						<p>
							<span class="font-medium">Counter-notice</span>
							<span class="text-fg-muted">{DATE.format(new Date(world.counteredAt))}</span>
						</p>
						<dl class={DETAILS}>
							<dt>From</dt>
							<dd class="whitespace-pre-line">{world.counter.name}, {world.counter.phone}, {world.counter.address}</dd>
							<dt>Signed</dt>
							<dd>{world.counter.signature}</dd>
						</dl>
						<p class="text-fg-muted">
							{#if world.counterSentAt}Sent on {DATE.format(new Date(world.counterSentAt))}.{:else}Not yet sent on.{/if}
							Lift between {liftedOn(world.counteredAt, COUNTER_NOTICE_WAIT.leastBusinessDays)} and
							{liftedOn(world.counteredAt, COUNTER_NOTICE_WAIT.mostBusinessDays)}, a day later for each public holiday
							before then, unless a court is asked to stop the infringement.
						</p>
					</div>
				{/if}
				<div class="flex flex-wrap gap-2">
					{#if world.counter && !world.counterSentAt}
						<ReasonAction
							label="Send counter-notice on"
							title="Send on the counter-notice for “{world.name}”"
							says="Whoever sent the notice is emailed a copy of the counter-notice, with the days between which the takedown is lifted."
							action="?/sendCounter"
							fields={{ [WORLD_FORM.world]: world.id }}
						/>
					{/if}
					<ReasonAction
						label="Lift takedown"
						title="Lift the takedown of “{world.name}”"
						says={world.kind === 'copyright' ? LIFT_STRIKE_SAYS : LIFT_SAYS}
						action="?/lift"
						fields={{ [WORLD_FORM.world]: world.id }}
					/>
				</div>
			</li>
		{/each}
	</ul>
{/if}
