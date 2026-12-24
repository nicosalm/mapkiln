<!--
	The realms' flags in the overview (PLAN D160), each by its realm's name: zoomed out, a flag tells a
	realm sooner than its letters do. A flag is part of the map as the name is: one size on it for
	every realm, edged with the halo the letters have, and it comes and goes with them. It takes no
	pointer.
-->
<script lang="ts">
	import { FLAG } from '@map/scene';
	import type { Editor } from './editor.svelte';
	import FlagPicture from './flag-picture.svelte';

	let { editor, share }: { editor: Editor; /** How far the overview has come, from 0 to 1. */ share: number } = $props();

	const px = $derived(editor.pixelsPerMeter);
	/** Where the page's origin is on the canvas. A pan changes only this. */
	const origin = $derived(editor.onCanvas({ x: 0, y: 0 }));
	const scale = $derived((editor.overviewFlagHeightM * px) / FLAG.height);
</script>

{#if share > 0}
	<div class="pointer-events-none absolute top-0 left-0" style:transform="translate({origin.x}px, {origin.y}px)" style:opacity={share} aria-hidden="true">
		{#each editor.overviewFlags as { id, look, x, y, edgeM, halo } (id)}
			<div class="absolute top-0 left-0" style:transform="translate({x * px}px, {y * px}px)" data-overview-flag={id}>
				<div style:box-shadow={halo && `0 0 0 ${edgeM * px}px ${halo}`}>
					<FlagPicture {look} style={editor.sceneStyle} {scale} />
				</div>
			</div>
		{/each}
	</div>
{/if}
