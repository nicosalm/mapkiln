<!--
	Worlds other people have shared with this person, to view or to edit: the second set on the
	worlds page (PLAN D70), there once there is one. Each card says whose world it is and what
	this person may do; an editor may rename one and take a backup of it, and none may move another's
	world to the trash.
-->
<script lang="ts">
	import { WORLD_GRID } from '../styles/surfaces';
	import { SECTION_HEADING } from '../styles/type';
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
		exporting,
		onshare,
	}: {
		worlds: CloudWorld[];
		now: number;
		previews: ReadonlyMap<string, Record<string, string>>;
		scheme: string;
		onrest: (id: string) => void;
		onleave: (id: string) => void;
		onpress: (id: string) => void;
		onrename: (world: CloudWorld) => void;
		onexport: (world: CloudWorld) => void;
		/** The world whose backup is being made, if one is. */
		exporting?: string;
		/** Shows who is in it, and lets the person leave. */
		onshare: (world: CloudWorld) => void;
	} = $props();
</script>

{#if worlds.length > 0}
	<section aria-labelledby="shared-worlds" class="flex flex-col gap-3">
		<h2 id="shared-worlds" class={SECTION_HEADING}>Shared with you</h2>
		<ul class={WORLD_GRID} aria-label="Worlds shared with you">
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
						onexport={world.role === 'editor' ? () => onexport(world) : undefined}
						exporting={exporting === world.id}
						onshare={() => onshare(world)}
						cloud
						shared={{ ownerName: world.ownerName, role: world.role }}
					/>
				</li>
			{/each}
		</ul>
	</section>
{/if}
