<!--
	Who else is in the world (PLAN M5): their avatars in the bar, each with its mark (D91), named
	for assistive technology and in a tooltip. Each tab is one presence, so a person in two tabs is
	shown once. The room vouches for the id beside a presence, so a mark is never borrowed.
-->
<script lang="ts">
	import { MARK_LABELS } from '../account/marks';
	import Avatar from '../components/account/avatar.svelte';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import type { RoomConnection } from '../sync/room-connection.svelte';
	import type { WorldMarks } from '../worlds/world-marks.svelte';

	let { room, selfId, marks }: { room: RoomConnection; selfId: string; marks?: WorldMarks } = $props();

	const people = $derived.by(() => {
		const seen = new Map<string, string>();
		for (const presence of room.others.values()) {
			if (presence.user.id !== selfId) seen.set(presence.user.id, presence.user.name);
		}
		return [...seen].map(([id, name]) => {
			const mark = marks?.of(id);
			return { id, name, mark, label: mark ? `${name}, ${MARK_LABELS[mark]}` : name };
		});
	});

	$effect(() => {
		void marks?.meet(people.map((person) => person.id));
	});
</script>

{#if people.length > 0}
	<ul class="flex -space-x-1.5" aria-label="Members">
		<!-- Each avatar lies over the next, so a mark at its foot is never covered. -->
		{#each people as person, index (person.id)}
			<li class="ring-surface rounded-full ring-2" style:z-index={people.length - index}>
				<Tooltip.Root>
					<Tooltip.Trigger explains>
						{#snippet child({ props })}
							<!-- A flex box, so no line of text leaves room under the avatar and lifts it in the bar. -->
							<span {...props} role="img" aria-label={person.label} class="flex rounded-full">
								<Avatar id={person.id} mark={person.mark} tooltip={false} overlapping />
							</span>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content side="bottom">{person.label}</Tooltip.Content>
				</Tooltip.Root>
			</li>
		{/each}
	</ul>
{/if}
