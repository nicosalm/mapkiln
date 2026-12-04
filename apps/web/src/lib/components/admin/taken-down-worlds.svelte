<!--
	The worlds taken down now, in the admin area (PLAN D92): each with why and when. A takedown is
	lifted with the reason, which the audit log keeps; the world stays private until its owner
	shares it again.
-->
<script lang="ts">
	import { REASON_MAX_LENGTH, WORLD_FORM } from '../../admin/forms';
	import type { TakenDownWorld } from '../../server/admin/flags';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';

	let { worlds }: { worlds: readonly TakenDownWorld[] } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const SUMMARY =
		'text-fg-muted focus-visible:ring-focus-ring/50 w-fit cursor-pointer rounded-sm text-sm outline-none focus-visible:ring-3';
</script>

{#if worlds.length === 0}
	<p class="text-fg-muted">No world is taken down.</p>
{:else}
	<ul class="flex flex-col divide-y rounded-md border" aria-label="Worlds taken down">
		{#each worlds as world (world.id)}
			<li class="flex flex-col gap-3 px-4 py-3">
				<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
					<span class="font-medium">{world.name}</span>
					<span class="text-fg-muted flex flex-wrap gap-x-4 text-sm">
						<a href="/admin/accounts/{world.ownerId}" class="underline underline-offset-2">{world.ownerName ?? 'Its owner'}</a>
						{#if world.takenAt}<span>Taken down {DATE.format(new Date(world.takenAt))}</span>{/if}
					</span>
				</div>
				<p class="text-sm">{world.reason}</p>
				<details class="flex flex-col gap-2">
					<summary class={SUMMARY}>Lift the takedown</summary>
					<form method="POST" action="?/lift" class="mt-2 flex flex-col gap-2">
						<input type="hidden" name={WORLD_FORM.world} value={world.id} />
						<div class="flex flex-wrap items-center gap-2">
							<label for="lift-{world.id}" class="sr-only">Why lift the takedown of {world.name}</label>
							<Input id="lift-{world.id}" name={WORLD_FORM.reason} required maxlength={REASON_MAX_LENGTH} placeholder="Why" class="w-72" />
							<Button type="submit" variant="outline">Lift</Button>
						</div>
						<p class="text-fg-muted text-sm">Its owner may share it again. It stays private until they do.</p>
					</form>
				</details>
			</li>
		{/each}
	</ul>
{/if}
