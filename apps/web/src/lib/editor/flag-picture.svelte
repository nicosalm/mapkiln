<!-- A flag (PLAN D160), in its style's colors for the scheme on screen. -->
<script lang="ts">
	import type { StylePack } from '@map/packs';
	import { FLAG, flagPixels } from '@map/scene';
	import { shownScheme } from '../theme/scheme';
	import { type FlagLook, flagDrawing, type SymbolArtOf, symbolArt } from './flags';
	import PixelPicture from './pixel-picture.svelte';

	let {
		look,
		style,
		scale = 1,
		cloth = false,
		label,
		class: className,
	}: {
		look: FlagLook;
		style: StylePack;
		scale?: number;
		/** Whether it is shown as cloth, with folds and an edge: for one shown large. */
		cloth?: boolean;
		label?: string;
		class?: string;
	} = $props();

	let artOf = $state.raw<SymbolArtOf>();
	// The prop counts as changed whenever its list is rebuilt. This changes only with the look itself.
	const drawn = $derived(look);
	const bearsSymbol = $derived(drawn.flag.symbol !== undefined);

	$effect(() => {
		if (!bearsSymbol || artOf) return;
		symbolArt().then(
			(read) => {
				artOf = read;
			},
			(error: unknown) => console.error('The flags’ symbols could not be read', error),
		);
	});

	const pixels = $derived(flagPixels(flagDrawing(drawn, style, shownScheme(), artOf), cloth));
</script>

<PixelPicture {pixels} width={FLAG.width} height={FLAG.height} {scale} {label} class={className} />
