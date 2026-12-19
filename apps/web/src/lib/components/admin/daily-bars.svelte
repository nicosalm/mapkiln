<!--
	A count a day as columns, such as the admin area's sign-ups (PLAN D49), with a line of the
	average over the week before each day, and the trend: the last week against the one before it.
	A day's count and its change from the day before show beside the pointer, or for the day the
	arrow keys have reached, each column named with both for screen readers. The panel holding it
	gives it its visible title; its own caption is read alone.
-->
<script lang="ts">

	let {
		title,
		legend,
		totalWords,
		days,
		units,
	}: {
		title: string;
		/** What a column is, in the legend: "Sign-ups per day". */
		legend: string;
		/** What the total over every day is, beside it: "sign-ups in the last 30 days". */
		totalWords: string;
		days: readonly { day: string; count: number }[];
		/** What is counted, one and many: "account", "accounts". */
		units: readonly [string, string];
	} = $props();

	const PLOT_HEIGHT_PX = 160;
	/** The marks' specs: a column at most 24 px thick, 2 px of surface between, a 4 px rounded end. */
	const COLUMN_MAX_PX = 24;
	const GAP_PX = 2;
	const CORNER_PX = 4;
	/** Room left of the plot for the counts its gridlines mark, and their gap from it. */
	const AXIS_PX = 32;
	const TICK_GAP_PX = 8;
	/** How far above its column a day's count stands. */
	const TOOLTIP_GAP_PX = 8;
	/** Round steps a top gridline takes: 1, 2 or 5 times a power of ten. */
	const NICE_STEPS = [1, 2, 5, 10];
	const DECIMAL = 10;

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
	/** The days an average and a trend are taken over. */
	const WEEK_DAYS = 7;
	const PERCENT = 100;
	const LINE_PX = 2;

	const total = $derived(days.reduce((sum, day) => sum + day.count, 0));
	const sumOf = (from: number, to: number) => days.slice(Math.max(0, from), to).reduce((sum, day) => sum + day.count, 0);
	/** Each day's average over the week ending on it; none until a week has passed. */
	const averages = $derived(days.map((_, index) => (index + 1 >= WEEK_DAYS ? sumOf(index + 1 - WEEK_DAYS, index + 1) / WEEK_DAYS : undefined)));
	/** The last week against the week before it, in whole percent; none where the week before had none. */
	const trend = $derived.by(() => {
		const last = sumOf(days.length - WEEK_DAYS, days.length);
		const before = sumOf(days.length - 2 * WEEK_DAYS, days.length - WEEK_DAYS);
		return before === 0 ? undefined : Math.round(((last - before) / before) * PERCENT);
	});
	const trendWords = $derived(
		trend === undefined
			? 'No data for last week'
			: trend === 0
				? 'Same as last week'
				: `${trend > 0 ? 'Up' : 'Down'} ${Math.abs(trend)}% from last week`,
	);
	/** A day's change from the day before; none for the first. */
	const changeAt = (index: number) =>
		index === 0 ? undefined : (days[index]?.count ?? 0) - (days[index - 1]?.count ?? 0);
	/** A day's change from the day before, in words. */
	function changeOf(index: number): string | undefined {
		const change = changeAt(index);
		if (change === undefined) return undefined;
		if (change === 0) return 'Same as the previous day';
		return `${change > 0 ? '+' : '−'}${Math.abs(change).toLocaleString('en-US')} from the previous day`;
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
	const column = $derived(Math.max(1, Math.min(COLUMN_MAX_PX, slot - GAP_PX)));
	const yOf = (count: number) => PLOT_HEIGHT_PX - (count / top) * PLOT_HEIGHT_PX;
	const xOf = (index: number) => AXIS_PX + index * slot + (slot - column) / 2;

	/** A column grown from the baseline, its data end rounded. */
	function columnPath(index: number, count: number): string {
		const x = xOf(index);
		const y = yOf(count);
		const r = Math.min(CORNER_PX, PLOT_HEIGHT_PX - y, column / 2);
		return `M${x},${PLOT_HEIGHT_PX}V${y + r}Q${x},${y} ${x + r},${y}H${x + column - r}Q${x + column},${y} ${x + column},${y + r}V${PLOT_HEIGHT_PX}Z`;
	}

	const dateOf = (day: string) => DATE.format(new Date(`${day}T00:00:00Z`));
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
		<span class="text-2xl font-semibold tracking-tight tabular-nums">{total.toLocaleString('en-US')}</span>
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
					<path d={columnPath(index, day.count)} class="fill-chart-mark" />
				{/if}
			{/each}
			{#if averageLine}
				<polyline points={averageLine} fill="none" class="stroke-fg" stroke-width={LINE_PX} stroke-linejoin="round" stroke-linecap="round" />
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
				<button
					bind:this={dayButtons[index]}
					type="button"
					tabindex={index === stop ? 0 : -1}
					aria-label={nameOf(day, index)}
					class="focus-visible:ring-focus-ring/50 h-full rounded-sm outline-none focus-visible:ring-3"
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
			<span>{dateOf(days[0].day)}</span>
			<span>{dateOf(days[days.length - 1].day)}</span>
		</div>
	{/if}
	<div class="text-fg-muted mt-1 flex items-center justify-center gap-4 text-xs" style:padding-left="{AXIS_PX}px" aria-hidden="true">
		<span class="flex items-center gap-1.5"><span class="bg-chart-mark size-2.5 rounded-sm"></span>{legend}</span>
		<span class="flex items-center gap-1.5"><span class="bg-fg h-0.5 w-3 rounded-full"></span>{WEEK_DAYS}-day average</span>
	</div>
</figure>
