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
	/** The canvas's own pixels: the picture's, or the screen's where it is shown smaller. */
	const own = $derived(
		smaller
			? { width: Math.max(1, Math.round(width * scale * density)), height: Math.max(1, Math.round(height * scale * density)) }
			: { width, height },
	);

	$effect(() => {
		const context = canvas?.getContext('2d');
		if (!context) return;
		const image = new ImageData(pixels, width, height);
		if (!smaller) {
			context.putImageData(image, 0, 0);
			return;
		}
		const whole = new OffscreenCanvas(width, height);
		whole.getContext('2d')?.putImageData(image, 0, 0);
		context.imageSmoothingQuality = 'high';
		context.clearRect(0, 0, own.width, own.height);
		context.drawImage(whole, 0, 0, own.width, own.height);
	});
</script>

<canvas
	bind:this={canvas}
	width={own.width}
	height={own.height}
	class={['block', !smaller && '[image-rendering:pixelated]', className]}
	style:width="{smaller ? own.width / density : width * scale}px"
	style:height="{smaller ? own.height / density : height * scale}px"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
></canvas>
