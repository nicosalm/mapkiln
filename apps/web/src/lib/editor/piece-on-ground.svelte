<!--
	A piece standing on the map's ground (PLAN D161), as Style settings shows each look and a piece's
	Details show it: in the middle of its frame, no larger than its picture is sharp.
-->
<script lang="ts">
	import type { StylePack } from '@map/packs';
	import { PICTURE } from '@map/pieces';
	import type { PieceItem, TerrainLook } from '@map/scene';
	import PiecePicture from './piece-picture.svelte';

	let {
		piece,
		style,
		light,
		ground,
		sidePx,
		label,
		class: className,
	}: {
		piece: Pick<PieceItem, 'shape' | 'look' | 'color'>;
		style: StylePack;
		light: TerrainLook['light'];
		/** The color of the ground it stands on. */
		ground: string;
		/** How large its picture is, at most half as many pixels as it is drawn in: a sharp screen has two to one of the page's. */
		sidePx: number;
		label?: string;
		class?: string;
	} = $props();

	/** How far right of its picture's middle, and how far below it, a piece of each look is seen, as shares of the picture's side. */
	const SEEN_OFF: Record<PieceItem['look'], { x: number; y: number }> = {
		carved: { x: 0.01, y: 0.11 },
		token: { x: -0.04, y: 0.07 },
	};
	const off = $derived(SEEN_OFF[piece.look]);
	const side = $derived(Math.min(sidePx, PICTURE.sidePx / 2));
</script>

<span class={['flex items-center justify-center overflow-hidden', className]} style:background-color={ground}>
	<span style:transform="translate({-off.x * side}px, {-off.y * side}px)">
		<PiecePicture {piece} {style} {light} sidePx={side} {label} class="max-w-none" />
	</span>
</span>
