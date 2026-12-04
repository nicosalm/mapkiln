<!--
	The worlds an account owns, in the admin area (PLAN D46): each with its size, its sharing, its
	members and when it was last edited. Any is opened to read, one is given to another account,
	named by its id or its email, and one in the trash is restored, each with the reason.
-->
<script lang="ts">
	import { formatBytes } from '../../admin/format';
	import { OPEN_TO_READ_SAYS, WORLD_FORM } from '../../admin/forms';
	import type { OwnedWorld } from '../../server/admin/accounts';
	import { Input } from '../ui/input/index.js';
	import ReasonAction from './reason-action.svelte';

	let { worlds, message }: { worlds: readonly OwnedWorld[]; message?: string } = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const TAG = 'text-fg-muted rounded-full border px-2 text-xs leading-5 whitespace-nowrap';
	const VISIBILITY = { private: 'Private', link: 'Anyone with the link', listed: 'In the gallery' } as const;
</script>

{#if worlds.length === 0}
	<p class="text-fg-muted">This account owns no cloud worlds.</p>
{:else}
	<ul class="flex flex-col divide-y rounded-md border" aria-label="Worlds it owns">
		{#each worlds as world (world.id)}
			<li class="flex flex-col gap-3 px-4 py-3">
				<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
					<span class="flex flex-wrap items-center gap-2">
						<span class="font-medium">{world.name}</span>
						{#if world.deletedAt}<span class={TAG}>In the trash</span>{/if}
						{#if world.takedownReason}<span class={TAG}>Taken down</span>{/if}
					</span>
					<span class="text-fg-muted flex flex-wrap gap-x-4 text-sm">
						<span>{formatBytes(world.docBytes)}</span>
						<span>{VISIBILITY[world.visibility]}</span>
						<span>{world.members === 1 ? '1 member' : `${world.members} members`}</span>
						<span>Edited {DATE.format(new Date(world.updatedAt))}</span>
					</span>
				</div>
				<div class="flex flex-wrap gap-2">
					<ReasonAction label="Open to read" title="Open “{world.name}” to read" says={OPEN_TO_READ_SAYS} action="?/view" fields={{ [WORLD_FORM.world]: world.id }} />
					{#if world.deletedAt}
						<ReasonAction
							label="Restore"
							title="Restore “{world.name}”"
							says="The world leaves the trash and returns to this account’s worlds as it was."
							action="?/restore"
							fields={{ [WORLD_FORM.world]: world.id }}
						/>
					{:else}
						<ReasonAction
							label="Give to another account"
							title="Give “{world.name}” to another account"
							says="The account named becomes the owner. This account stays on as an editor."
							action="?/transfer"
							fields={{ [WORLD_FORM.world]: world.id }}
						>
							{#snippet extra()}
								<div class="flex flex-col gap-1.5">
									<label for="to-{world.id}" class="text-sm font-medium">New owner</label>
									<Input id="to-{world.id}" name={WORLD_FORM.to} required placeholder="Account id or email" autocomplete="off" />
								</div>
							{/snippet}
						</ReasonAction>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
{/if}
{#if message}
	<p role="alert" class="text-danger-text text-sm">{message}</p>
{/if}
