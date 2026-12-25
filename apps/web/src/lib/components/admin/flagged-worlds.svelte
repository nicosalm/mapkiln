<!--
	The gallery's flags waiting for review in the admin area (PLAN D86, D92), by world, the one flagged
	last first: its newest flags, each with its reason and note. A world is opened to read, its flags
	dismissed, or it is taken down, each with the reason, which the audit log keeps.
-->
<script lang="ts">
	import { OPEN_TO_READ_SAYS, TAKE_DOWN_SAYS, WORLD_FORM } from '../../admin/forms';
	import { FLAG_LABELS } from '../../gallery/flags';
	import type { FlaggedWorld } from '../../server/admin/flags';
	import ReasonAction from './reason-action.svelte';

	let { worlds }: { worlds: readonly FlaggedWorld[] } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	/** How a world is shared, as the sentence under its name says it. */
	const VISIBILITY = { private: 'private', link: 'shared by link', listed: 'listed in the gallery' } as const;
	const UNNAMED = 'Unnamed owner';
	/** A flag's parts, named on the left and given on the right. */
	const DETAILS = 'grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 [&_dd]:text-fg-muted';
</script>

{#if worlds.length === 0}
	<p class="text-fg-muted">No flags are waiting for review.</p>
{:else}
	<ul class="flex flex-col divide-y" aria-label="Flagged worlds">
		{#each worlds as world (world.id)}
			{@const more = world.flagCount - world.flags.length}
			<li class="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
				<div class="flex flex-col gap-0.5">
					<span class="font-medium">{world.name}</span>
					<p class="text-fg-muted text-xs break-words">
						Owned by <a href="/admin/accounts/{world.ownerId}" class="text-fg underline underline-offset-2">{world.ownerName ?? UNNAMED}</a>
						and {VISIBILITY[world.visibility]}, with {world.flagCount === 1 ? '1 flag' : `${world.flagCount.toLocaleString('en-US')} flags`}.
					</p>
				</div>
				<ul class="flex flex-col gap-3" aria-label="Flags on {world.name}">
					{#each world.flags as flag (flag.id)}
						<li class="text-sm">
							<dl class={DETAILS}>
								<dt>Reason</dt>
								<dd>{FLAG_LABELS[flag.kind]}</dd>
								<dt>Sent</dt>
								<dd>{DATE.format(new Date(flag.createdAt))}</dd>
								{#if flag.note}
									<dt>Note</dt>
									<dd class="break-words">{flag.note}</dd>
								{/if}
							</dl>
						</li>
					{/each}
				</ul>
				{#if more > 0}
					<p class="text-fg-muted text-xs">{more === 1 ? 'One older flag is not shown.' : `${more.toLocaleString('en-US')} older flags are not shown.`}</p>
				{/if}
				<div class="flex flex-wrap gap-2">
					<ReasonAction label="Open read-only" title="Open “{world.name}” read-only" says={OPEN_TO_READ_SAYS} action="?/view" fields={{ [WORLD_FORM.world]: world.id }} />
					<ReasonAction
						label="Dismiss flags"
						title="Dismiss the flags on “{world.name}”"
						says="The flags are closed and the world stays as it is."
						action="?/dismiss"
						fields={{ [WORLD_FORM.world]: world.id }}
					/>
					<!-- A world already taken down is not taken down again: its flags are dismissed. -->
					{#if !world.takenDown}
						<ReasonAction
							label="Take down"
							title="Take down “{world.name}”"
							says={TAKE_DOWN_SAYS}
							action="?/takeDown"
							fields={{ [WORLD_FORM.world]: world.id }}
							destructive
						/>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
{/if}
