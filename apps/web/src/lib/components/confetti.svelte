<!--
	Confetti thrown once across a card, from a thing on it: squares in a map legend's colors, on the
	pixel grid of the site's ink scenes. Set first in the card, it lies under whatever there is
	positioned. It is decoration: hidden from a screen reader, clear of the pointer, and left out
	where motion is unwanted.
-->
<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { allFallen, patchAt, throwPieces } from './confetti';

	let {
		from,
	}: {
		/** What it is thrown from the middle of. */
		from: HTMLElement | undefined;
	} = $props();

	const COLORS = ['--legend-1', '--legend-2', '--legend-3', '--legend-4'];
	const MS_PER_S = 1000;

	let canvas = $state<HTMLCanvasElement>();
	let done = $state(false);

	$effect(() => {
		const context = canvas?.getContext('2d');
		if (!canvas || !context || !from) return;
		const card = canvas.getBoundingClientRect();
		const start = from.getBoundingClientRect();
		const x = start.left + start.width / 2 - card.left;
		const y = start.top + start.height / 2 - card.top;
		const style = getComputedStyle(canvas);
		const colors = COLORS.map((name) => style.getPropertyValue(name).trim());
		const pieces = throwPieces(x, card.width - x);
		canvas.width = Math.round(card.width * devicePixelRatio);
		canvas.height = Math.round(card.height * devicePixelRatio);
		context.scale(devicePixelRatio, devicePixelRatio);
		context.translate(x, y);

		let thrownMs: number | undefined;
		let frame = requestAnimationFrame(function draw(nowMs) {
			thrownMs ??= nowMs;
			const seconds = (nowMs - thrownMs) / MS_PER_S;
			context.clearRect(-x, -y, card.width, card.height);
			for (const piece of pieces) {
				const patch = patchAt(piece, seconds);
				context.fillStyle = colors[Math.floor(piece.color * colors.length)] ?? '';
				context.fillRect(patch.x, patch.y, patch.width, patch.height);
			}
			if (allFallen(pieces, seconds, card.height - y)) done = true;
			else frame = requestAnimationFrame(draw);
		});
		return () => cancelAnimationFrame(frame);
	});
</script>

{#if !done && !prefersReducedMotion.current}
	<canvas bind:this={canvas} class="pointer-events-none absolute inset-0 size-full" aria-hidden="true" data-slot="confetti"></canvas>
{/if}
