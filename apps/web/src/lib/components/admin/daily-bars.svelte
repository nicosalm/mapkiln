<!--
	A count a day, or a week, as columns, such as the admin area's sign-ups (PLAN D49), in pixels
	that are solid at the count and thin toward the baseline (Nico's pick, 2026-12-29), with a line
	of the average over the span before each column (a week of days, a month of weeks) and the trend:
	that span last against the one before it. The line is smooth and rimmed in the card's color, so
	it reads over the pixels, and ends in a dot at the latest. A column's count and its change from the one before
	show beside the pointer, or for the column the arrow keys have reached, each named with both for
	screen readers. The panel holding it gives it its visible title; its own caption is read alone.
-->
<script lang="ts">
	import { isFilled, rectPath } from './dither';

	let {
		title,
		legend,
		totalWords,
		days,
		units,
		per = 'day',
		onopen,
	}: {
		title: string;
		/** What a column is, in the legend: "Sign-ups per day". */
		legend: string;
		/** What the total over every day is, beside it: "sign-ups in the last 30 days". */
		totalWords: string;
		/** Each column's count, named by the day it covers or begins. */
		days: readonly { day: string; count: number }[];
		/** What is counted, one and many: "account", "accounts". */
		units: readonly [string, string];
		/** What each column counts over. */
		per?: 'day' | 'week';
		/**
		 * Shows what is behind a column, by its place, and whether the keyboard asked; without it a
		 * column is read and not pressed.
		 */
		onopen?: (index: number, byKeys: boolean) => void;
	} = $props();

	/** How each kind of column is averaged, compared and named. */
	const PER = {
		day: { span: 7, average: '7-day average', last: 'last week', previous: 'the previous day', dated: (date: string) => date },
		week: { span: 4, average: '4-week average', last: 'last month', previous: 'the previous week', dated: (date: string) => `Week of ${date}` },
	} as const;
	const kind = $derived(PER[per]);

	const PLOT_HEIGHT_PX = 160;
	/** The marks' specs: a column at most 24 px thick, 2 px of surface between, in pixels of 3 px. */
	const COLUMN_MAX_PX = 24;
	const GAP_PX = 2;
	const PIXEL_PX = 3;
	/** The share of a column's pixels that are filled at the baseline. */
	const LEAST_FILLED = 0.25;
	/** Room left of the plot for the counts its gridlines mark, and their gap from it. */
	const AXIS_PX = 32;
	const TICK_GAP_PX = 8;
	/** How far above its column a day's count stands. */
	const TOOLTIP_GAP_PX = 8;
	/** Round steps a top gridline takes: 1, 2 or 5 times a power of ten. */
	const NICE_STEPS = [1, 2, 5, 10];
	const DECIMAL = 10;

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
	const PERCENT = 100;
	const LINE_PX = 2;
	const RIM_PX = 1;
	const END_RADIUS_PX = 3;

	const total = $derived(days.reduce((sum, day) => sum + day.count, 0));
	const sumOf = (from: number, to: number) => days.slice(Math.max(0, from), to).reduce((sum, day) => sum + day.count, 0);
	/** Each column's average over the span ending on it; none until a span has passed. */
	const averages = $derived(
		days.map((_, index) => (index + 1 >= kind.span ? sumOf(index + 1 - kind.span, index + 1) / kind.span : undefined)),
	);
	/** The last span against the one before it, in whole percent; none where the one before had none. */
	const trend = $derived.by(() => {
		const last = sumOf(days.length - kind.span, days.length);
		const before = sumOf(days.length - 2 * kind.span, days.length - kind.span);
		return before === 0 ? undefined : Math.round(((last - before) / before) * PERCENT);
	});
	const trendWords = $derived(
		trend === undefined
			? `No data for ${kind.last}`
			: trend === 0
				? `Same as ${kind.last}`
				: `${trend > 0 ? 'Up' : 'Down'} ${Math.abs(trend)}% from ${kind.last}`,
	);
	/** A day's change from the day before; none for the first. */
	const changeAt = (index: number) =>
		index === 0 ? undefined : (days[index]?.count ?? 0) - (days[index - 1]?.count ?? 0);
	/** A day's change from the day before, in words. */
	function changeOf(index: number): string | undefined {
		const change = changeAt(index);
		if (change === undefined) return undefined;
		if (change === 0) return `Same as ${kind.previous}`;
		return `${change > 0 ? '+' : '−'}${Math.abs(change).toLocaleString('en-US')} from ${kind.previous}`;
	}

	let width = $state(0);
	let active = $state<number | undefined>(undefined);

	/** The least round number at or above the largest count, which the top gridline marks. */
	const top = $derived.by(() => {
		const largest = Math.max(1, ...days.map((day) => day.count));
		const power = DECIMAL ** Math.floor(Math.log10(largest));
		return (NICE_STEPS.find((step) => step * power >= largest) ?? DECIMAL) * power;
	});
	const ticks = $derived(top % 2 === 0 ? [0, top / 2, top] : [0, top]);
	const slot = $derived(days.length > 0 ? Math.max(0, width - AXIS_PX) / days.length : 0);
	/** How many pixels a column is across: whole ones, so every column has the same edges. */
	const across = $derived(Math.max(1, Math.floor(Math.min(COLUMN_MAX_PX, slot - GAP_PX) / PIXEL_PX)));
	const column = $derived(across * PIXEL_PX);
	const yOf = (count: number) => PLOT_HEIGHT_PX - (count / top) * PLOT_HEIGHT_PX;
	const xOf = (index: number) => Math.round(AXIS_PX + index * slot + (slot - column) / 2);

	/** A column's pixels up from the baseline, under a solid end that stands at the count itself. */
	function columnPath(index: number, count: number): string {
		const x = xOf(index);
		const heightPx = PLOT_HEIGHT_PX - yOf(count);
		const rows = Math.max(0, Math.ceil(heightPx / PIXEL_PX) - 1);
		let path = rectPath(x, yOf(count), column, heightPx - rows * PIXEL_PX);
		for (let row = 0; row < rows; row += 1) {
			const share = LEAST_FILLED + (1 - LEAST_FILLED) * (row / rows);
			for (let at = 0; at < across; at += 1) {
				if (!isFilled(at, row, share)) continue;
				path += rectPath(x + at * PIXEL_PX, PLOT_HEIGHT_PX - (row + 1) * PIXEL_PX, PIXEL_PX, PIXEL_PX);
			}
		}
		return path;
	}

	const axisDate = (day: string) => DATE.format(new Date(`${day}T00:00:00Z`));
	const dateOf = (day: string) => kind.dated(axisDate(day));
	const countOf = (count: number) => `${count.toLocaleString('en-US')} ${count === 1 ? units[0] : units[1]}`;
	const nameOf = (day: { day: string; count: number }, index: number) =>
		[countOf(day.count), dateOf(day.day), changeOf(index)].filter(Boolean).join(', ');
	const averageLine = $derived(
		averages
			.map((average, index) => (average === undefined ? undefined : `${xOf(index) + column / 2},${yOf(average)}`))
			.filter(Boolean)
			.join(' '),
	);
	/** The day that takes the keyboard when it comes to the chart: the one last reached, else the latest. */
	let reached = $state<number | undefined>(undefined);
	const stop = $derived(reached ?? days.length - 1);
	const dayButtons: HTMLButtonElement[] = [];

	/** The arrow keys go from day to day, Home and End to the first and the latest. */
	function onkeydown(event: KeyboardEvent, at: number) {
		const last = days.length - 1;
		const moves: Record<string, number> = {
			ArrowLeft: Math.max(0, at - 1),
			ArrowRight: Math.min(last, at + 1),
			Home: 0,
			End: last,
		};
		const next = moves[event.key];
		if (next === undefined) return;
		event.preventDefault();
		reached = next;
		dayButtons[next]?.focus();
	}
</script>

<figure class="flex flex-col gap-3">
	<figcaption class="sr-only">{title}. {trendWords}.</figcaption>
	<p class="mb-3 flex flex-wrap items-baseline gap-x-2" aria-hidden="true">
		<span class="text-lg font-semibold tabular-nums">{total.toLocaleString('en-US')}</span>
		<span class="text-fg-muted text-sm">{totalWords}</span>
		<span class={['text-sm font-medium tabular-nums', trend === undefined || trend === 0 ? 'text-fg-muted' : trend > 0 ? 'text-rise' : 'text-fall']}>
			({trendWords.charAt(0).toLowerCase()}{trendWords.slice(1)})
		</span>
	</p>
	<div bind:clientWidth={width} class="relative">
		<svg width={width} height={PLOT_HEIGHT_PX} aria-hidden="true" class="block overflow-visible">
			{#each ticks as tick (tick)}
				<line x1={AXIS_PX} x2={width} y1={yOf(tick)} y2={yOf(tick)} class="stroke-border" stroke-width="1" />
				<text x={AXIS_PX - TICK_GAP_PX} y={yOf(tick)} text-anchor="end" dominant-baseline="middle" class="fill-fg-muted text-xs tabular-nums">
					{tick.toLocaleString('en-US')}
				</text>
			{/each}
			{#each days as day, index (day.day)}
				{#if index === active}
					<rect x={AXIS_PX + index * slot} y="0" width={slot} height={PLOT_HEIGHT_PX} class="fill-accent" />
				{/if}
				{#if day.count > 0}
					<path d={columnPath(index, day.count)} class="fill-chart-mark" shape-rendering="crispEdges" />
				{/if}
			{/each}
			{#if averageLine}
				<polyline points={averageLine} fill="none" class="stroke-surface-raised" stroke-width={LINE_PX + 2 * RIM_PX} stroke-linejoin="round" stroke-linecap="round" />
				<polyline points={averageLine} fill="none" class="stroke-fg" stroke-width={LINE_PX} stroke-linejoin="round" stroke-linecap="round" />
				<circle cx={xOf(days.length - 1) + column / 2} cy={yOf(averages.at(-1) ?? 0)} r={END_RADIUS_PX} class="fill-fg stroke-surface-raised" stroke-width={RIM_PX} paint-order="stroke" />
			{/if}
		</svg>
		{#if active !== undefined && days[active]}
			<p
				class="bg-foreground text-background pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-md px-3 py-1.5 text-xs whitespace-nowrap"
				style:left="{xOf(active) + column / 2}px"
				style:top="{yOf(days[active].count) - TOOLTIP_GAP_PX}px"
			>
				<span class="font-semibold">{countOf(days[active].count)}</span>
				{dateOf(days[active].day)}
				{#if changeOf(active)}
					{@const change = changeAt(active) ?? 0}
					<span class={['block font-medium', change > 0 ? 'text-rise-inverse' : change < 0 ? 'text-fall-inverse' : 'opacity-80']}>{changeOf(active)}</span>
				{/if}
			</p>
		{/if}
		<fieldset
			aria-label={title}
			class="absolute top-0 flex"
			style:left="{AXIS_PX}px"
			style:height="{PLOT_HEIGHT_PX}px"
			onpointerleave={() => (active = undefined)}
		>
			{#each days as day, index (day.day)}
				<!-- A day is a stop for the keyboard to read. It shows the hand only where a press shows what is behind it. -->
				{@const opens = onopen !== undefined && day.count > 0}
				<button
					bind:this={dayButtons[index]}
					type="button"
					tabindex={index === stop ? 0 : -1}
					aria-label={nameOf(day, index)}
					aria-haspopup={opens ? 'dialog' : undefined}
					class={['focus-visible:ring-focus-ring/50 h-full rounded-sm outline-none focus-visible:ring-3', !opens && 'cursor-default']}
					onclick={(event) => opens && onopen?.(index, event.detail === 0)}
					style:width="{slot}px"
					onpointerenter={() => (active = index)}
					onfocus={() => {
						active = index;
						reached = index;
					}}
					onblur={() => (active = undefined)}
					onkeydown={(event) => onkeydown(event, index)}
				></button>
			{/each}
		</fieldset>
	</div>
	{#if days.length > 0}
		<div class="text-fg-muted flex justify-between text-xs tabular-nums" style:padding-left="{AXIS_PX}px">
			<span>{axisDate(days[0].day)}</span>
			<span>{axisDate(days[days.length - 1].day)}</span>
		</div>
	{/if}
	<div class="text-fg-muted mt-1 flex items-center justify-center gap-4 text-xs" style:padding-left="{AXIS_PX}px" aria-hidden="true">
		<span class="flex items-center gap-1.5"><span class="bg-chart-mark size-2.5"></span>{legend}</span>
		<span class="flex items-center gap-1.5"><span class="bg-fg h-0.5 w-3 rounded-full"></span>{kind.average}</span>
	</div>
</figure>
