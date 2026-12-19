<!--
	The others' pointers over the map, each with their name (PLAN M5), in the color of the person's
	identicon (D54), so a pointer matches its avatar. A pointer is sent as a point of the ground, so
	it stands over the same place on every screen, whatever each person's view.
-->
<script lang="ts">
	import MousePointer2Icon from '@lucide/svelte/icons/mouse-pointer-2';
	import { identiconOf } from '../account/identicon';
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
							at: editor.screenOf(presence.pointer),
						},
					]
				: [],
		),
	);
</script>

{#each pointing as person (person.id)}
	<div class="pointer-events-none absolute top-0 left-0 z-10 flex items-start" style:transform="translate({person.at.x}px, {person.at.y}px)" aria-hidden="true">
		<MousePointer2Icon class="size-5" style="color: {person.hue}; fill: {person.hue}" />
		<span
			class="text-fg mt-4 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap"
			style:border-color={person.hue}
			style:background-color="color-mix(in oklch, {person.hue} var(--identicon-ground), var(--surface))"
		>
			{person.name}
		</span>
	</div>
{/each}
