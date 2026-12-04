<!--
	A count a day as columns, such as the admin area's sign-ups (PLAN D49). One series, so no
	legend: the heading says what is drawn. A day's count shows beside the pointer, or for the day
	the arrow keys have reached, and every count is in the table under it as well.
-->
<script lang="ts">
	let {
		title,
		days,
		units,
	}: {
		title: string;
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
	const nameOf = (day: { day: string; count: number }) => `${countOf(day.count)}, ${dateOf(day.day)}`;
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
	<figcaption class="font-semibold">{title}</figcaption>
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
		</svg>
		{#if active !== undefined && days[active]}
			<p
				class="bg-foreground text-background pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-md px-3 py-1.5 text-xs whitespace-nowrap"
				style:left="{xOf(active) + column / 2}px"
				style:top="{yOf(days[active].count) - TOOLTIP_GAP_PX}px"
			>
				<span class="font-semibold">{countOf(days[active].count)}</span>
				{dateOf(days[active].day)}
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
					aria-label={nameOf(day)}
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
	<details>
		<summary class="text-fg-muted focus-visible:ring-focus-ring/50 w-fit cursor-pointer rounded-sm text-sm outline-none focus-visible:ring-3">
			As a table
		</summary>
		<table class="mt-2 text-sm tabular-nums">
			<thead>
				<tr class="text-fg-muted text-left">
					<th scope="col" class="pr-8 font-normal">Day</th>
					<th scope="col" class="font-normal capitalize">{units[1]}</th>
				</tr>
			</thead>
			<tbody>
				{#each days as day (day.day)}
					<tr>
						<td class="pr-8">{dateOf(day.day)}</td>
						<td>{day.count.toLocaleString('en-US')}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</details>
</figure>
