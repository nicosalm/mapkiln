<!--
	What MapKiln does, on the landing page (PLAN D131): a list of tabs, the one chosen held down, with
	its picture beside the list and its heading and words under it. On a narrow screen the picture
	comes straight after the list. Every picture fills one frame, and every feature's words share one
	box as tall as the longest, so nothing on the page moves as the tabs change. The arrow keys go from
	one tab to the next, Home and End to the first and the last; only the chosen one is a stop of the
	Tab key.

	It tours the features by itself, a bar filling under the tab shown until the next
	(`dwell-bar.svelte`): one that stands still for as long as it takes to look at or to read, any
	other for as long as its panel says (`tour.ts`). The tour rests while the panel is out of sight or the focus is in the
	list, so nothing focused is taken away, and it ends for good once a visitor chooses anything.
-->
<script lang="ts" module>
	/** How long the tour stays on a picture that stands still, by what it asks of a visitor. */
	const LINGER = { look: '--duration-linger', read: '--duration-read' } as const;

	export interface Feature<Id extends string> {
		id: Id;
		/** The tab's name: the thing's standard name, one word. */
		label: string;
		heading: string;
		text: string;
		/** On the tour, a picture to look at or a page to read; otherwise its panel says how far through it is. */
		lingers?: keyof typeof LINGER;
	}
</script>

<script lang="ts" generics="Id extends string">
	import { type Snippet, untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { type Picture, readAhead } from '../../read-ahead';
	import { PAGE_CARD } from '../../styles/surfaces.js';
	import { durationMs } from '../../theme/duration';
	import DwellBar from './dwell-bar.svelte';
	import { runClock, type TourStep } from './tour';

	let {
		features,
		chosen = $bindable(),
		label,
		firstPictures,
		panel,
	}: {
		features: readonly Feature<Id>[];
		chosen: Id;
		/** What the list of tabs is, for a screen reader. */
		label: string;
		/** What a feature's panel may open at: read before it is shown, so the frame never stands empty. */
		firstPictures?: (id: Id) => readonly Picture[];
		/** The chosen feature's picture, which fills the frame, and its step of the tour. */
		panel: Snippet<[Id, TourStep]>;
	} = $props();

	/** The shape of the frame every panel fills. */
	const PANEL_ASPECT = '16 / 10';
	/** How much of the panel is in sight before the tour runs on it. */
	const IN_SIGHT = 0.5;

	const uid = $props.id();
	const tabs: HTMLButtonElement[] = $state([]);
	const feature = $derived(features.find((item) => item.id === chosen) ?? features[0]);

	let taken = $state(false);
	let seen = $state(false);
	let focused = $state(false);
	let progress = $state(0);
	let root = $state<HTMLElement>();
	let shown = $state<HTMLElement>();

	const touring = $derived(!taken && !prefersReducedMotion.current);
	const running = $derived(touring && seen && !focused);

	/** A visitor chose a feature: it is shown, and the tour ends. */
	function take(id: Id) {
		chosen = id;
		taken = true;
	}

	/** The feature the tour goes on to. */
	const next = $derived(features[(features.findIndex((item) => item.id === chosen) + 1) % features.length]?.id);

	function advance() {
		progress = 0;
		if (next) chosen = next;
	}

	function readFirst(id: Id | undefined) {
		if (id && firstPictures) void readAhead(firstPictures(id));
	}
	$effect(() => {
		if (running) readFirst(next);
	});

	/** The step of one feature: what its panel reports once another is shown is let go. */
	function stepOf(id: Id): TourStep {
		return {
			get on() {
				return touring;
			},
			get running() {
				return running && chosen === id;
			},
			report(fraction) {
				if (chosen !== id || !touring) return;
				progress = Math.min(fraction, 1);
				if (progress === 1 && running) advance();
			},
			stop() {
				taken = true;
			},
		};
	}
	const step = $derived(stepOf(chosen));

	$effect(() => {
		if (!running || !feature?.lingers) return;
		const lingerMs = durationMs(LINGER[feature.lingers]);
		const lingering = step;
		return runClock((deltaMs) => lingering.report(untrack(() => progress) + deltaMs / lingerMs));
	});

	$effect(() => {
		if (!shown) return;
		const watcher = new IntersectionObserver(
			([entry]) => {
				seen = entry?.isIntersecting ?? false;
			},
			{ threshold: IN_SIGHT },
		);
		watcher.observe(shown);
		return () => watcher.disconnect();
	});

	const STEPS: Record<string, (index: number, last: number) => number> = {
		ArrowDown: (index, last) => (index === last ? 0 : index + 1),
		ArrowRight: (index, last) => (index === last ? 0 : index + 1),
		ArrowUp: (index, last) => (index === 0 ? last : index - 1),
		ArrowLeft: (index, last) => (index === 0 ? last : index - 1),
		Home: () => 0,
		End: (_, last) => last,
	};

	function onkeydown(event: KeyboardEvent, index: number) {
		const step = STEPS[event.key];
		if (!step) return;
		event.preventDefault();
		const next = step(index, features.length - 1);
		const id = features[next]?.id;
		if (id) take(id);
		tabs[next]?.focus();
	}

	const TAB =
		'hover:bg-surface-hover aria-selected:bg-well aria-selected:inset-shadow-well relative flex w-full items-center overflow-hidden rounded-md px-3 py-2 text-left font-sans text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-focus-ring/50';
</script>

<div
	bind:this={root}
	class="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:grid-rows-[auto_1fr] lg:gap-x-14"
	onfocusin={() => (focused = true)}
	onfocusout={(event) => (focused = root?.contains(event.relatedTarget as Node | null) ?? false)}
>
	<div role="tablist" aria-orientation="vertical" aria-label={label} class="grid grid-cols-3 gap-1 lg:grid-cols-1">
		{#each features as item, index (item.id)}
			<button
				bind:this={tabs[index]}
				type="button"
				role="tab"
				id="{uid}-tab-{item.id}"
				aria-selected={chosen === item.id}
				aria-controls="{uid}-panel"
				tabindex={chosen === item.id ? 0 : -1}
				class={TAB}
				onpointerenter={() => readFirst(item.id)}
				onclick={() => take(item.id)}
				onkeydown={(event) => onkeydown(event, index)}
			>
				{#if touring && chosen === item.id}<DwellBar fraction={progress} />{/if}
				<span class="relative">{item.label}</span>
			</button>
		{/each}
	</div>
	<div
		bind:this={shown}
		id="{uid}-panel"
		role="tabpanel"
		aria-labelledby="{uid}-tab-{chosen}"
		class="{PAGE_CARD} relative self-start overflow-hidden lg:col-start-2 lg:row-span-2 lg:row-start-1"
		style:aspect-ratio={PANEL_ASPECT}
	>
		{@render panel(chosen, step)}
	</div>
	<div class="grid lg:self-end lg:border-t lg:pt-6">
		{#each features as item (item.id)}
			<div class={['col-start-1 row-start-1 flex flex-col gap-3', item !== feature && 'invisible']}>
				<h3 class="text-xl font-semibold tracking-tight text-balance">{item.heading}</h3>
				<p class="text-fg-muted leading-relaxed text-pretty">{item.text}</p>
			</div>
		{/each}
	</div>
</div>
