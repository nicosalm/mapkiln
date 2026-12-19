<!--
	A whole in parts as a thin ring (the admin area's stats, PLAN D49): each part an arc in its own
	chart color, a gap between, the whole's count in the middle, and beside it a legend naming each
	part with its count and share. Nico's pick of three looks (2026-12-18). The legend is the chart
	as read; the ring is for the eye.
-->
<script lang="ts">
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
	const RING_PX = 10;
	/** The gap between two parts, as a share of a turn. */
	const GAP_TURNS = 0.004;
	const PERCENT = 100;
	const RADIUS = (SIZE_PX - RING_PX) / 2;
	const CENTER = SIZE_PX / 2;
	const TURN = 2 * Math.PI;
	const CLASSES = ['stroke-chart-1', 'stroke-chart-2', 'stroke-chart-3', 'stroke-chart-4'] as const;
	const SWATCHES = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4'] as const;

	const total = $derived(parts.reduce((sum, part) => sum + part.count, 0));
	const shareOf = (count: number) => (total === 0 ? '0%' : `${Math.round((count / total) * PERCENT)}%`);

	/** A point of the ring at a share of a turn from its top, clockwise. */
	const pointAt = (turns: number) => [CENTER + RADIUS * Math.sin(turns * TURN), CENTER - RADIUS * Math.cos(turns * TURN)];

	/** Each part with any count, as an arc from where the part before it ended. */
	const arcs = $derived.by(() => {
		const shown = parts.map((part, index) => ({ ...part, index })).filter((part) => part.count > 0);
		const gap = shown.length > 1 ? GAP_TURNS : 0;
		let at = 0;
		return shown.map((part) => {
			const span = part.count / total;
			const from = at + gap;
			const to = at + span - gap;
			at += span;
			const [x0, y0] = pointAt(from);
			const [x1, y1] = pointAt(Math.max(from, to));
			const large = to - from > 1 / 2 ? 1 : 0;
			// A part that is the whole is a circle: an arc cannot end where it starts.
			const whole = shown.length === 1;
			return { index: part.index, whole, path: `M${x0},${y0}A${RADIUS},${RADIUS} 0 ${large} 1 ${x1},${y1}` };
		});
	});
</script>

<figure class="flex flex-wrap items-center gap-6">
	<figcaption class="sr-only">{title}</figcaption>
	<div class="relative shrink-0" style:width="{SIZE_PX}px" style:height="{SIZE_PX}px" aria-hidden="true">
		<svg width={SIZE_PX} height={SIZE_PX} class="block" aria-hidden="true">
			<circle cx={CENTER} cy={CENTER} r={RADIUS} fill="none" class="stroke-border" stroke-width={RING_PX} />
			{#each arcs as arc (arc.index)}
				{#if arc.whole}
					<circle cx={CENTER} cy={CENTER} r={RADIUS} fill="none" class={CLASSES[arc.index]} stroke-width={RING_PX} />
				{:else}
					<path d={arc.path} fill="none" class={CLASSES[arc.index]} stroke-width={RING_PX} />
				{/if}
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
					<span class="{SWATCHES[index]} size-2.5 shrink-0 rounded-sm" aria-hidden="true"></span>{part.label}
				</dt>
				<dd class="text-fg-muted tabular-nums">{part.count.toLocaleString('en-US')} ({shareOf(part.count)})</dd>
			</div>
		{/each}
	</dl>
</figure>
