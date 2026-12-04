<!--
	The gallery's flags waiting for review in the admin area (PLAN D86, D92), by world, the one
	flagged last first: its newest flags, with each one's reason and note. A world is opened to read,
	its flags dismissed, or it is taken down, each with the reason, which the audit log keeps.
-->
<script lang="ts">
	import { OPEN_TO_READ_SAYS, WORLD_FORM } from '../../admin/forms';
	import { FLAG_LABELS } from '../../gallery/flags';
	import type { FlaggedWorld } from '../../server/admin/flags';
	import ReasonAction from './reason-action.svelte';

	let { worlds }: { worlds: readonly FlaggedWorld[] } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const VISIBILITY = { private: 'Private', link: 'Anyone with the link', listed: 'In the gallery' } as const;
	const UNNAMED = 'Owner with no name';
</script>

{#if worlds.length === 0}
	<p class="text-fg-muted">No flags are waiting for review.</p>
{:else}
	<ul class="flex flex-col divide-y rounded-md border" aria-label="Flagged worlds">
		{#each worlds as world (world.id)}
			{@const more = world.flagCount - world.flags.length}
			<li class="flex flex-col gap-3 px-4 py-3">
				<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
					<span class="font-medium">{world.name}</span>
					<span class="text-fg-muted flex flex-wrap gap-x-4 text-sm">
						<a href="/admin/accounts/{world.ownerId}" class="underline underline-offset-2">{world.ownerName ?? UNNAMED}</a>
						<span>{VISIBILITY[world.visibility]}</span>
						<span>{world.flagCount === 1 ? '1 flag' : `${world.flagCount.toLocaleString('en-US')} flags`}</span>
					</span>
				</div>
				<ul class="flex flex-col gap-1 text-sm" aria-label="Flags on {world.name}">
					{#each world.flags as flag (flag.id)}
						<li>
							<span class="font-medium">{FLAG_LABELS[flag.kind]}</span>
							<span class="text-fg-muted">{DATE.format(new Date(flag.createdAt))}</span>
							{#if flag.note}<p class="text-fg-muted">{flag.note}</p>{/if}
						</li>
					{/each}
				</ul>
				{#if more > 0}
					<p class="text-fg-muted text-sm">{more === 1 ? 'One older flag is not shown.' : `${more.toLocaleString('en-US')} older flags are not shown.`}</p>
				{/if}
				<div class="flex flex-wrap gap-2">
					<ReasonAction label="Open to read" title="Open “{world.name}” to read" says={OPEN_TO_READ_SAYS} action="?/view" fields={{ [WORLD_FORM.world]: world.id }} />
					<ReasonAction
						label="Dismiss flags"
						title="Dismiss the flags on “{world.name}”"
						says="The flags are closed and the world stays as it is."
						action="?/dismiss"
						fields={{ [WORLD_FORM.world]: world.id }}
					/>
					<ReasonAction
						label="Take down"
						title="Take down “{world.name}”"
						says="The world becomes private: it leaves the gallery, its link stops working and its owner is emailed the reason."
						action="?/takeDown"
						fields={{ [WORLD_FORM.world]: world.id }}
						destructive
					/>
				</div>
			</li>
		{/each}
	</ul>
{/if}
