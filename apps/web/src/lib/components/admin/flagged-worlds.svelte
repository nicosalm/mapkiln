<!--
	The gallery's flags waiting for review in the admin area (PLAN D86, D92), by world, the newest
	first: each flag's reason and note. A world is opened to read, its flags dismissed, or it is
	taken down, each with the reason, which the audit log keeps.
-->
<script lang="ts">
	import { REASON_MAX_LENGTH, WORLD_FORM } from '../../admin/forms';
	import { FLAG_LABELS } from '../../gallery/flags';
	import type { FlaggedWorld } from '../../server/admin/flags';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';

	let { worlds }: { worlds: readonly FlaggedWorld[] } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const VISIBILITY = { private: 'Private', link: 'Anyone with the link', listed: 'In the gallery' } as const;
	const SUMMARY =
		'text-fg-muted focus-visible:ring-focus-ring/50 w-fit cursor-pointer rounded-sm text-sm outline-none focus-visible:ring-3';
	const ACTIONS = [
		{ action: 'view', summary: 'Open to read', button: 'Open', why: 'Why open', says: 'It opens here to view for a quarter of an hour. No one in it sees you there.' },
		{ action: 'dismiss', summary: 'Dismiss its flags', button: 'Dismiss', why: 'Why dismiss the flags on', says: 'Nothing changes for the world.' },
		{ action: 'takeDown', summary: 'Take it down', button: 'Take down', why: 'Why take down', says: 'It is made private, out of the gallery and its link, and its owner is emailed the reason.' },
	] as const;
</script>

{#if worlds.length === 0}
	<p class="text-fg-muted">No flags are waiting.</p>
{:else}
	<ul class="flex flex-col divide-y rounded-md border" aria-label="Flagged worlds">
		{#each worlds as world (world.id)}
			<li class="flex flex-col gap-3 px-4 py-3">
				<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
					<span class="font-medium">{world.name}</span>
					<span class="text-fg-muted flex flex-wrap gap-x-4 text-sm">
						<a href="/admin/accounts/{world.ownerId}" class="underline underline-offset-2">{world.ownerName ?? 'Its owner'}</a>
						<span>{VISIBILITY[world.visibility]}</span>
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
				{#each ACTIONS as step (step.action)}
					<details class="flex flex-col gap-2">
						<summary class={SUMMARY}>{step.summary}</summary>
						<form method="POST" action="?/{step.action}" class="mt-2 flex flex-col gap-2">
							<input type="hidden" name={WORLD_FORM.world} value={world.id} />
							<div class="flex flex-wrap items-center gap-2">
								<label for="{step.action}-{world.id}" class="sr-only">{step.why} {world.name}</label>
								<Input id="{step.action}-{world.id}" name={WORLD_FORM.reason} required maxlength={REASON_MAX_LENGTH} placeholder="Why" class="w-72" />
								<Button type="submit" variant="outline">{step.button}</Button>
							</div>
							<p class="text-fg-muted text-sm">{step.says}</p>
						</form>
					</details>
				{/each}
			</li>
		{/each}
	</ul>
{/if}
