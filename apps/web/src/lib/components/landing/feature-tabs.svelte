<!--
	What MapKiln does, on the landing page (PLAN D131): a list of tabs, the one chosen held down, its
	heading and words under the list, their last line level with the foot of its picture beside it.
	The arrow keys go from one to the next, Home and End to the first and the last, as a list of
	tabs does; only the chosen one is a stop of the Tab key.

	It tours the features by itself, a bar filling under the tab shown until the next
	(`dwell-bar.svelte`): one that lingers for `--duration-linger`, any other for as long as its
	panel says (`tour.ts`). The tour rests while the panel is out of sight or the focus is in the
	list, so nothing focused is taken away, and it ends for good once a visitor chooses anything.
-->
<script lang="ts" module>
	import type { TextLink } from '../site/linked-text.svelte';

	export interface Feature<Id extends string> {
		id: Id;
		/** The tab's name: the thing's standard name, one word. */
		label: string;
		heading: string;
		text: string;
		/** Words of `text`, said once there, that lead to a page of the site. */
		link?: TextLink;
		/** On the tour, whether it is shown for a set time; otherwise its panel says how far through it is. */
		lingers?: boolean;
	}
</script>

<script lang="ts" generics="Id extends string">
	import { type Snippet, untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { durationMs } from '../../theme/duration';
	import LinkedText from '../site/linked-text.svelte';
	import DwellBar from './dwell-bar.svelte';
	import { runClock, type TourStep } from './tour';

	let {
		features,
		chosen = $bindable(),
		label,
		panel,
	}: {
		features: readonly Feature<Id>[];
		chosen: Id;
		/** What the list of tabs is, for a screen reader. */
		label: string;
		/** The chosen feature's picture, and its step of the tour. */
		panel: Snippet<[Id, TourStep]>;
	} = $props();

	const LINGER = '--duration-linger';
	/** Every panel fills one frame of this shape, so nothing moves as the tabs change. */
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

	function advance() {
		const at = features.findIndex((item) => item.id === chosen);
		const id = features[(at + 1) % features.length]?.id;
		progress = 0;
		if (id) chosen = id;
	}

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
		const lingerMs = durationMs(LINGER);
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
	class="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-14"
	onfocusin={() => (focused = true)}
	onfocusout={(event) => (focused = root?.contains(event.relatedTarget as Node | null) ?? false)}
>
	<div class="flex flex-col gap-6">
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
					onclick={() => take(item.id)}
					onkeydown={(event) => onkeydown(event, index)}
				>
					{#if touring && chosen === item.id}<DwellBar fraction={progress} />{/if}
					<span class="relative">{item.label}</span>
				</button>
			{/each}
		</div>
		{#if feature}
			<div class="flex flex-col gap-3 border-t pt-6 lg:mt-auto">
				<h3 class="text-xl font-semibold tracking-tight text-balance">{feature.heading}</h3>
				<p class="text-fg-muted leading-relaxed text-pretty"><LinkedText text={feature.text} link={feature.link} /></p>
			</div>
		{/if}
	</div>
	<div bind:this={shown} id="{uid}-panel" role="tabpanel" aria-labelledby="{uid}-tab-{chosen}" style:aspect-ratio={PANEL_ASPECT}>
		{@render panel(chosen, step)}
	</div>
</div>
