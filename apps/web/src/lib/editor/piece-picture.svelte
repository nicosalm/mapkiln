<!-- A piece as the map draws it (PLAN D161), in its style's material and the scheme on screen, its shadow under it. -->
<script lang="ts">
	import type { StylePack } from '@map/packs';
	import { artKey, PICTURE, type PieceArtSet, pieceDrawing, piecePicture, pieceShadow } from '@map/pieces';
	import type { PieceItem, TerrainLook } from '@map/scene';
	import { shownScheme } from '../theme/scheme';
	import { pieceArt } from './piece-art';

	let {
		piece,
		style,
		light,
		sidePx,
		label,
		shadowless = false,
		class: className,
	}: {
		piece: Pick<PieceItem, 'shape' | 'look' | 'color'>;
		style: StylePack;
		/** The way toward the map's light. */
		light: TerrainLook['light'];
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
		const drawing = pieceDrawing(piece, style.pieces, style.palette[shownScheme()], shownScheme(), light);
		const figure = piecePicture(own, drawing);
		const { sidePx: side } = PICTURE;
		context.clearRect(0, 0, side, side);
		for (const pixels of shadowless ? [figure] : [pieceShadow(own, piece.look, light), figure]) {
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
