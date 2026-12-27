<!--
	All of the world's land in a small picture, in the style and the scheme on screen (PLAN D164). The map's
	own canvas draws it, so it is there in the first frame.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { devicePixelRatio } from 'svelte/reactivity/window';
	import { shownScheme } from '../theme/scheme';
	import { pagePictureBounds } from '../worlds/preview';
	import type { Editor } from './editor.svelte';

	let { editor, label }: { editor: Editor; label: string } = $props();

	let frame = $state<HTMLElement>();
	let width = $state(0);

	const part = $derived(editor.scene && pagePictureBounds(editor.scene));

	$effect(() => {
		const { takePicture } = editor;
		const widthPx = Math.round(width * (devicePixelRatio.current ?? 1));
		if (!takePicture || !part || widthPx === 0) return;
		// Another scheme is another picture. The map takes up its colors, and a new scene, before this looks.
		shownScheme();
		let stale = false;
		void tick().then(() => {
			if (stale) return;
			const picture = takePicture(part, widthPx);
			picture.className = 'size-full';
			frame?.replaceChildren(picture);
		});
		return () => {
			stale = true;
		};
	});
</script>

{#if part}
	<div
		bind:this={frame}
		bind:clientWidth={width}
		role="img"
		aria-label={label}
		class="border-border-strong bg-surface-sunken overflow-hidden rounded-lg border"
		style:aspect-ratio="{part.maxX - part.minX} / {part.maxY - part.minY}"
		data-slot="world-picture"
	></div>
{/if}
