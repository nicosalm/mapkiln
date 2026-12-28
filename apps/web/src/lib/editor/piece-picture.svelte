<!-- A piece as the map draws it (PLAN D161), in its color by the scheme on screen, its shadow under it. -->
<script lang="ts">
	import type { StylePack } from '@map/packs';
	import { artKey, PICTURE, type PieceArtSet, pieceDrawing, piecePicture, pieceShadow } from '@map/pieces';
	import type { PieceItem } from '@map/scene';
	import { shownScheme } from '../theme/scheme';
	import { pieceArt } from './piece-art';

	let {
		piece,
		style,
		sidePx,
		label,
		shadowless = false,
		class: className,
	}: {
		piece: Pick<PieceItem, 'shape' | 'look' | 'color'>;
		style: StylePack;
		sidePx: number;
		label?: string;
		/** Whether it is shown without its shadow, as in a row of a menu, which is no ground. */
		shadowless?: boolean;
		class?: string;
	} = $props();

	let art = $state.raw<PieceArtSet>();
	let canvas = $state<HTMLCanvasElement>();

	pieceArt().then(
		(read) => {
			art = read;
		},
		(error: unknown) => console.error('The pieces could not be read', error),
	);

	$effect(() => {
		const own = art?.get(artKey(piece.shape, piece.look));
		const context = canvas?.getContext('2d');
		if (!own || !context) return;
		const figure = piecePicture(own, pieceDrawing(piece, style.palette[shownScheme()]));
		const { sidePx: side } = PICTURE;
		context.clearRect(0, 0, side, side);
		for (const pixels of shadowless ? [figure] : [pieceShadow(piece.look), figure]) {
			const layer = new OffscreenCanvas(side, side);
			layer.getContext('2d')?.putImageData(new ImageData(pixels, side, side), 0, 0);
			context.drawImage(layer, 0, 0);
		}
	});
</script>

<canvas
	bind:this={canvas}
	width={PICTURE.sidePx}
	height={PICTURE.sidePx}
	class={['block', className]}
	style:width="{sidePx}px"
	style:height="{sidePx}px"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
></canvas>
