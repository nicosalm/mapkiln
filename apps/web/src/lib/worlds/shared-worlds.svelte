<!--
	Worlds other people have shared with this person, to view or to edit: the second set on the
	worlds page (PLAN D70). Each card says whose world it is and what this person may do; an
	editor may rename one, and none may move another's world to the trash. A guest has none, and
	is told that an account is what others share with.
-->
<script lang="ts">
	import type { CloudWorld } from './cloud';
	import WorldCard from './world-card.svelte';

	let {
		worlds,
		now,
		previews,
		scheme,
		onrest,
		onleave,
		onpress,
		onrename,
		onexport,
		onshare,
	}: {
		/** Undefined for a guest. */
		worlds: CloudWorld[] | undefined;
		now: number;
		previews: ReadonlyMap<string, Record<string, string>>;
		scheme: string;
		onrest: (id: string) => void;
		onleave: (id: string) => void;
		onpress: (id: string) => void;
		onrename: (world: CloudWorld) => void;
		onexport: (world: CloudWorld) => void;
		/** Shows who is in it, and lets the person leave. */
		onshare: (world: CloudWorld) => void;
	} = $props();
</script>

<section aria-labelledby="shared-worlds" class="flex flex-col gap-6">
	<div class="flex flex-col gap-1">
		<h2 id="shared-worlds" class="text-2xl font-semibold tracking-tight">Shared with you</h2>
		<p class="text-fg-muted text-sm">Worlds others have invited you to, to view or to edit.</p>
	</div>
	{#if worlds && worlds.length > 0}
		<ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Worlds shared with you">
			{#each worlds as world (world.id)}
				<li>
					<WorldCard
						world={{ id: world.id, name: world.name, createdAt: world.createdAt, updatedAt: world.updatedAt }}
						{now}
						preview={previews.get(world.id)?.[scheme]}
						onrest={() => onrest(world.id)}
						onleave={() => onleave(world.id)}
						onpress={() => onpress(world.id)}
						onrename={world.role === 'editor' ? () => onrename(world) : undefined}
						onexport={() => onexport(world)}
						onshare={() => onshare(world)}
						cloud
						shared={{ ownerName: world.ownerName, role: world.role }}
					/>
				</li>
			{/each}
		</ul>
	{:else}
		<div class="bg-surface flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-12 text-center">
			<p class="font-medium">Nothing is shared with you yet</p>
			<p class="text-fg-muted max-w-md text-sm">
				{worlds ? 'When someone invites you to a world, it shows here.' : 'Others share worlds with an account: sign in to see them here.'}
			</p>
		</div>
	{/if}
</section>
