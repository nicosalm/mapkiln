<!--
	A picture drawn a pixel at a time, such as a flag. Shown at its own size or larger, at a whole number
	of screen pixels to each of its own, its edges stay crisp. Shown smaller, it is averaged down once to
	the very pixels of the screen, as a browser left to shrink it drops some rows and keeps others. Named,
	it is an image to a screen reader; unnamed, decoration.
-->
<script lang="ts">
	import { devicePixelRatio } from 'svelte/reactivity/window';

	let {
		pixels,
		width,
		height,
		scale = 1,
		label,
		class: className,
	}: {
		/** Red, green, blue and opacity to each pixel, row by row. */
		pixels: Uint8ClampedArray<ArrayBuffer>;
		width: number;
		height: number;
		/** CSS pixels to one of its own. */
		scale?: number;
		label?: string;
		class?: string;
	} = $props();

	let canvas = $state<HTMLCanvasElement>();

	const smaller = $derived(scale < 1);
	const density = $derived(devicePixelRatio.current ?? 1);
	/** How many pixels the canvas has along a side: the picture's, or the screen's where it is shown smaller. */
	const shownAs = (length: number) => (smaller ? Math.max(1, Math.round(length * scale * density)) : length);
	const ownWidth = $derived(shownAs(width));
	const ownHeight = $derived(shownAs(height));

	/** The picture at its own size: kept while only the size it is shown at changes, as in a zoom. */
	const whole = $derived.by(() => {
		const drawn = new OffscreenCanvas(width, height);
		drawn.getContext('2d')?.putImageData(new ImageData(pixels, width, height), 0, 0);
		return drawn;
	});

	$effect(() => {
		const context = canvas?.getContext('2d');
		if (!context) return;
		if (!smaller) {
			context.putImageData(new ImageData(pixels, width, height), 0, 0);
			return;
		}
		context.imageSmoothingQuality = 'high';
		context.clearRect(0, 0, ownWidth, ownHeight);
		context.drawImage(whole, 0, 0, ownWidth, ownHeight);
	});
</script>

<canvas
	bind:this={canvas}
	width={ownWidth}
	height={ownHeight}
	class={['block', !smaller && '[image-rendering:pixelated]', className]}
	style:width="{smaller ? ownWidth / density : width * scale}px"
	style:height="{smaller ? ownHeight / density : height * scale}px"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
></canvas>
