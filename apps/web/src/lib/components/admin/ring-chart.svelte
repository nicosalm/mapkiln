<!--
	A whole in parts as a ring (the admin area's stats, PLAN D49): each part an arc in its own chart
	color, a gap between, the whole's count in the middle, and beside it a legend naming each part
	with its count and share. It is drawn in pixels that thin toward the middle, as the columns
	beside it are toward their baseline (Nico's pick, 2026-12-29). The legend is the chart as read;
	the ring is for the eye.
-->
<script lang="ts">
	import { isFilled, rectPath } from './dither';

	let {
		title,
		parts,
		units,
	}: {
		/** What the ring shows, read for the ring. */
		title: string;
		/** The parts, in the order of their colors, `--chart-1` onwards. */
		parts: readonly { label: string; count: number }[];
		/** What is counted, one and many, under the whole's count: "account", "accounts". */
		units: readonly [string, string];
	} = $props();

	const SIZE_PX = 140;
	const RING_PX = 16;
	const PIXEL_PX = 2;
	/** The gap between two parts. */
	const GAP_PX = 2;
	/** The share of the ring's pixels that are filled at its inner edge. */
	const LEAST_FILLED = 0.25;
	const PERCENT = 100;
	const CENTER = SIZE_PX / 2;
	const PIXELS_ACROSS = SIZE_PX / PIXEL_PX;
	const TURN = 2 * Math.PI;
	const CLASSES = ['fill-chart-1', 'fill-chart-2', 'fill-chart-3', 'fill-chart-4'] as const;
	const SWATCHES = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4'] as const;

	const total = $derived(parts.reduce((sum, part) => sum + part.count, 0));
	const shareOf = (count: number) => (total === 0 ? '0%' : `${Math.round((count / total) * PERCENT)}%`);

	/** The ring's filled pixels, each with how far round from the top it lies, as a share of a turn. */
	const PIXELS = (() => {
		const pixels: { x: number; y: number; turns: number; radius: number }[] = [];
		for (let row = 0; row < PIXELS_ACROSS; row += 1) {
			for (let column = 0; column < PIXELS_ACROSS; column += 1) {
				const dx = (column + 1 / 2) * PIXEL_PX - CENTER;
				const dy = (row + 1 / 2) * PIXEL_PX - CENTER;
				const radius = Math.hypot(dx, dy);
				const out = (radius - (CENTER - RING_PX)) / RING_PX;
				if (out < 0 || out > 1) continue;
				if (!isFilled(column, row, LEAST_FILLED + (1 - LEAST_FILLED) * out)) continue;
				const turns = (Math.atan2(dx, -dy) / TURN + 1) % 1;
				pixels.push({ x: column * PIXEL_PX, y: row * PIXEL_PX, turns, radius });
			}
		}
		return pixels;
	})();
	const pathOf = (pixels: readonly { x: number; y: number }[]) =>
		pixels.map(({ x, y }) => rectPath(x, y, PIXEL_PX, PIXEL_PX)).join('');

	/** Each part with any count, as the pixels from where the part before it ended. */
	const arcs = $derived.by(() => {
		const shown = parts.map((part, index) => ({ ...part, index })).filter((part) => part.count > 0);
		const gapPx = shown.length > 1 ? GAP_PX / 2 : 0;
		let at = 0;
		return shown.map((part) => {
			const from = at;
			const to = at + part.count / total;
			at = to;
			const own = PIXELS.filter(({ turns, radius }) => {
				const fromEdgePx = Math.min(turns - from, to - turns) * TURN * radius;
				return fromEdgePx >= gapPx;
			});
			return { index: part.index, path: pathOf(own.length > 0 ? own : [nearest((from + to) / 2)]) };
		});
	});

	/** The outermost pixel at a share of a turn: a part too small for a pixel of its own is shown by one. */
	function nearest(turns: number): { x: number; y: number } {
		const x = CENTER + (CENTER - PIXEL_PX) * Math.sin(turns * TURN);
		const y = CENTER - (CENTER - PIXEL_PX) * Math.cos(turns * TURN);
		const snapped = (px: number) => Math.floor(px / PIXEL_PX) * PIXEL_PX;
		return { x: snapped(x), y: snapped(y) };
	}
</script>

<figure class="flex flex-wrap items-center gap-6">
	<figcaption class="sr-only">{title}</figcaption>
	<div class="relative shrink-0" style:width="{SIZE_PX}px" style:height="{SIZE_PX}px" aria-hidden="true">
		<svg width={SIZE_PX} height={SIZE_PX} class="block" aria-hidden="true">
			{#if total === 0}<path d={pathOf(PIXELS)} class="fill-border" shape-rendering="crispEdges" />{/if}
			{#each arcs as arc (arc.index)}
				<path d={arc.path} class={CLASSES[arc.index]} shape-rendering="crispEdges" />
			{/each}
		</svg>
		<span class="absolute inset-0 flex flex-col items-center justify-center">
			<span class="text-xl font-semibold tracking-tight tabular-nums">{total.toLocaleString('en-US')}</span>
			<span class="text-fg-muted text-xs">{total === 1 ? units[0] : units[1]}</span>
		</span>
	</div>
	<dl class="flex min-w-48 flex-1 flex-col gap-2 text-sm">
		{#each parts as part, index (part.label)}
			<div class="flex items-center justify-between gap-4">
				<dt class="flex items-center gap-2">
					<span class="{SWATCHES[index]} size-2.5 shrink-0" aria-hidden="true"></span>{part.label}
				</dt>
				<dd class="text-fg-muted tabular-nums">{part.count.toLocaleString('en-US')} ({shareOf(part.count)})</dd>
			</div>
		{/each}
	</dl>
</figure>
