<!--
	What MapKiln does, on the landing page (PLAN D131): a list of tabs, the one chosen held down, its
	heading and words under the list and its picture beside it. The arrow keys go from one to the
	next, Home and End to the first and the last, as a list of tabs does; only the chosen one is a
	stop of the Tab key.
-->
<script lang="ts" module>
	export interface Feature<Id extends string> {
		id: Id;
		/** The tab's name: the thing's standard name, one word. */
		label: string;
		heading: string;
		text: string;
	}
</script>

<script lang="ts" generics="Id extends string">
	import type { Snippet } from 'svelte';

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
		/** The chosen feature's picture. */
		panel: Snippet<[Id]>;
	} = $props();

	const uid = $props.id();
	const tabs: HTMLButtonElement[] = $state([]);
	const feature = $derived(features.find((item) => item.id === chosen) ?? features[0]);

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
		if (id) chosen = id;
		tabs[next]?.focus();
	}

	const TAB =
		'hover:bg-surface-hover aria-selected:bg-well aria-selected:inset-shadow-well flex w-full items-center rounded-md px-3 py-2 text-left font-sans text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-focus-ring/50';
</script>

<div class="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-14">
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
					onclick={() => (chosen = item.id)}
					onkeydown={(event) => onkeydown(event, index)}
				>
					{item.label}
				</button>
			{/each}
		</div>
		{#if feature}
			<div class="flex flex-col gap-3 border-t pt-6">
				<h3 class="text-xl font-semibold tracking-tight text-balance">{feature.heading}</h3>
				<p class="text-fg-muted leading-relaxed text-pretty">{feature.text}</p>
			</div>
		{/if}
	</div>
	<!-- Tall enough for the tallest picture, so the page below stays put as the tabs change. -->
	<div id="{uid}-panel" role="tabpanel" aria-labelledby="{uid}-tab-{chosen}" class="min-h-[28rem]">
		{@render panel(chosen)}
	</div>
</div>
