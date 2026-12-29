<!--
	The latitudes the landing page's editor offers (PLAN D94): one press moves its world to each,
	and the map's climate follows. A world setting like any other, so Undo takes it back. None is
	shown chosen while the world stands at a latitude between them. A column in the corner, so the
	classes of the tool in hand keep the middle of the top, as in the editor.
-->
<script lang="ts">
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { FLOAT_CARD } from '#lib/styles/surfaces.js';
	import { LANDING_LATITUDES, latitudeName } from './landing-editor.js';

	let {
		latitude,
		onchoose,
		widthPx = $bindable(0),
	}: {
		latitude: number | undefined;
		onchoose: (degrees: number) => void;
		/** How wide the card is drawn. */
		widthPx?: number;
	} = $props();
</script>

<div class="{FLOAT_CARD} absolute top-3 right-3 p-1" bind:offsetWidth={widthPx}>
	<ToggleGroup.Root
		type="single"
		bind:value={
			() => String(latitude),
			(value) => {
				if (value !== '') onchoose(Number(value));
			}
		}
		orientation="vertical"
		aria-label="Latitude"
		class="flex-col"
	>
		{#each LANDING_LATITUDES as degrees (degrees)}
			<ToggleGroup.Item value={String(degrees)} class="text-sm tabular-nums">{latitudeName(degrees)}</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
</div>
