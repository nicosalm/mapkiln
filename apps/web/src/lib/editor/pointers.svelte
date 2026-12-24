<!--
	The others' pointers over the map, each with their name (PLAN M5), in the color of the person's
	identicon (D54), so a pointer matches its avatar. A pointer is sent as a point of the ground, so
	it stands over the same place on every screen, whatever each person's view. While they carry
	something over the map, a piece or a settlement, the arrow is a closed hand.
-->
<script lang="ts">
	import HandGrabIcon from '@lucide/svelte/icons/hand-grab';
	import MousePointer2Icon from '@lucide/svelte/icons/mouse-pointer-2';
	import { identiconGround, identiconOf } from '../account/identicon';
	import type { RoomConnection } from '../sync/room-connection.svelte';
	import type { Editor } from './editor.svelte';

	let { editor, room }: { editor: Editor; room: RoomConnection } = $props();

	const pointing = $derived(
		[...room.others].flatMap(([id, presence]) =>
			presence.pointer
				? [
						{
							id,
							name: presence.user.name,
							hue: `var(--identicon-${identiconOf(presence.user.id).color})`,
							holds: presence.holding !== undefined,
							at: editor.screenOf(presence.pointer),
						},
					]
				: [],
		),
	);
</script>

{#each pointing as person (person.id)}
	<div class="pointer-events-none absolute top-0 left-0 z-10 flex items-start" style:transform="translate({person.at.x}px, {person.at.y}px)" aria-hidden="true">
		{#if person.holds}
			<!-- The closed hand is held by its middle, where the arrow is held by its tip. -->
			<HandGrabIcon class="text-surface -mt-2.5 -ml-2.5 size-6" style="fill: {person.hue}" />
		{:else}
			<MousePointer2Icon class="size-5" style="color: {person.hue}; fill: {person.hue}" />
		{/if}
		<span
			class="text-fg mt-4 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap"
			style:border-color={person.hue}
			style:background-color={identiconGround(person.hue)}
		>
			{person.name}
		</span>
	</div>
{/each}
