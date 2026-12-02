<!--
	Who else is in the world (PLAN M5): their avatars in the bar, named for assistive technology
	and in a tooltip. Each tab is one presence, so a person in two tabs is shown once.
-->
<script lang="ts">
	import Avatar from '../components/account/avatar.svelte';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import type { RoomConnection } from '../sync/room-connection.svelte';

	let { room, selfId }: { room: RoomConnection; selfId: string } = $props();

	const people = $derived.by(() => {
		const seen = new Map<string, string>();
		for (const presence of room.others.values()) {
			if (presence.user.id !== selfId) seen.set(presence.user.id, presence.user.name);
		}
		return [...seen].map(([id, name]) => ({ id, name }));
	});
</script>

{#if people.length > 0}
	<ul class="flex -space-x-1.5" aria-label="People in this world">
		{#each people as person (person.id)}
			<li class="ring-surface rounded-full ring-2">
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<span {...props} role="img" aria-label={person.name} class="block rounded-full">
								<Avatar name={person.name} tooltip={false} />
							</span>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content side="bottom">{person.name}</Tooltip.Content>
				</Tooltip.Root>
			</li>
		{/each}
	</ul>
{/if}
