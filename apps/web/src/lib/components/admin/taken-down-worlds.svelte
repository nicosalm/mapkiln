<!--
	The worlds taken down now, in the admin area (PLAN D92): each with why and when. A takedown is
	lifted with the reason, which the audit log keeps; the world stays private until its owner
	shares it again.
-->
<script lang="ts">
	import { WORLD_FORM } from '../../admin/forms';
	import type { TakenDownWorld } from '../../server/admin/flags';
	import ReasonAction from './reason-action.svelte';

	let { worlds }: { worlds: readonly TakenDownWorld[] } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const UNNAMED = 'Owner with no name';
</script>

{#if worlds.length === 0}
	<p class="text-fg-muted">No worlds are taken down.</p>
{:else}
	<ul class="flex flex-col divide-y rounded-md border" aria-label="Worlds taken down">
		{#each worlds as world (world.id)}
			<li class="flex flex-col gap-3 px-4 py-3">
				<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
					<span class="font-medium">{world.name}</span>
					<span class="text-fg-muted flex flex-wrap gap-x-4 text-sm">
						<a href="/admin/accounts/{world.ownerId}" class="underline underline-offset-2">{world.ownerName ?? UNNAMED}</a>
						{#if world.takenAt}<span>Taken down {DATE.format(new Date(world.takenAt))}</span>{/if}
					</span>
				</div>
				<p class="text-sm"><span class="text-fg-muted">Reason:</span> {world.reason}</p>
				<div class="flex flex-wrap gap-2">
					<ReasonAction
						label="Lift takedown"
						title="Lift the takedown of “{world.name}”"
						says="Its owner can share it again. It stays private until they do."
						action="?/lift"
						fields={{ [WORLD_FORM.world]: world.id }}
					/>
				</div>
			</li>
		{/each}
	</ul>
{/if}
