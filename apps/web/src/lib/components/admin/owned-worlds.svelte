<!--
	The worlds an account owns, in the admin area (PLAN D46): each with its size, its sharing, its
	people and when it was last edited. Any is opened to read, one is given to another account,
	named by its id or its email, and one in the trash is brought back, each with the reason.
-->
<script lang="ts">
	import { formatBytes } from '../../admin/format';
	import { REASON_MAX_LENGTH, WORLD_FORM } from '../../admin/forms';
	import type { AdminAccount } from '../../server/admin/accounts';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';

	let { worlds, message }: { worlds: AdminAccount['worlds']; message?: string } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const TAG = 'text-fg-muted rounded-full border px-2 text-xs leading-5 whitespace-nowrap';
	const VISIBILITY = { private: 'Private', link: 'Anyone with the link', listed: 'In the gallery' } as const;
	const SUMMARY =
		'text-fg-muted focus-visible:ring-focus-ring/50 w-fit cursor-pointer rounded-sm text-sm outline-none focus-visible:ring-3';
</script>

{#if worlds.length === 0}
	<p class="text-fg-muted">Owns no cloud world.</p>
{:else}
	<ul class="flex flex-col divide-y rounded-md border" aria-label="Worlds it owns">
		{#each worlds as world (world.id)}
			<li class="flex flex-col gap-3 px-4 py-3">
				<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
					<span class="flex items-center gap-2">
						<span class="font-medium">{world.name}</span>
						{#if world.deletedAt}<span class={TAG}>In the trash</span>{/if}
						{#if world.takedownReason}<span class={TAG}>Taken down</span>{/if}
					</span>
					<span class="text-fg-muted flex flex-wrap gap-x-4 text-sm">
						<span>{formatBytes(world.docBytes)}</span>
						<span>{VISIBILITY[world.visibility]}</span>
						<span>{world.members === 1 ? '1 person' : `${world.members} people`}</span>
						<span>Edited {DATE.format(new Date(world.updatedAt))}</span>
					</span>
				</div>
				{#if world.deletedAt}
					<form method="POST" action="?/restore" class="flex flex-wrap items-center gap-2">
						<input type="hidden" name={WORLD_FORM.world} value={world.id} />
						<label for="restore-{world.id}" class="sr-only">Why bring back {world.name}</label>
						<Input id="restore-{world.id}" name={WORLD_FORM.reason} required maxlength={REASON_MAX_LENGTH} placeholder="Why bring it back" class="w-56" />
						<Button type="submit" variant="outline">Bring back</Button>
					</form>
				{:else}
					<details class="flex flex-col gap-2">
						<summary class={SUMMARY}>Give to another account</summary>
						<form method="POST" action="?/transfer" class="mt-2 flex flex-col gap-2">
							<input type="hidden" name={WORLD_FORM.world} value={world.id} />
							<div class="flex flex-wrap items-center gap-2">
								<label for="to-{world.id}" class="sr-only">Account to give {world.name} to</label>
								<Input id="to-{world.id}" name={WORLD_FORM.to} required placeholder="Account id or email" class="w-72" />
								<label for="why-{world.id}" class="sr-only">Why give {world.name} away</label>
								<Input id="why-{world.id}" name={WORLD_FORM.reason} required maxlength={REASON_MAX_LENGTH} placeholder="Why" class="w-56" />
								<Button type="submit" variant="outline">Give</Button>
							</div>
							<p class="text-fg-muted text-sm">The account that owns it now stays on as an editor.</p>
						</form>
					</details>
				{/if}
				<details class="flex flex-col gap-2">
					<summary class={SUMMARY}>Open to read</summary>
					<form method="POST" action="?/view" class="mt-2 flex flex-col gap-2">
						<input type="hidden" name={WORLD_FORM.world} value={world.id} />
						<div class="flex flex-wrap items-center gap-2">
							<label for="read-{world.id}" class="sr-only">Why open {world.name}</label>
							<Input id="read-{world.id}" name={WORLD_FORM.reason} required maxlength={REASON_MAX_LENGTH} placeholder="Why" class="w-72" />
							<Button type="submit" variant="outline">Open</Button>
						</div>
						<p class="text-fg-muted text-sm">It opens here to view for a quarter of an hour. No one in it sees you there.</p>
					</form>
				</details>
			</li>
		{/each}
	</ul>
{/if}
{#if message}
	<p role="alert" class="text-danger-text text-sm">{message}</p>
{/if}
