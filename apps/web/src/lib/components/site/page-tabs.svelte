<!--
	The views of a page, at the end of its head (PLAN D115): joined outlined segments, drawn as the
	editor's stage switch draws a stage, each a link to a view with an address of its own, the one
	open marked. A view may carry a count: a plain figure, or a filled one where it asks to be
	looked at.
-->
<script lang="ts" module>
	export interface PageTab {
		href: string;
		label: string;
		current: boolean;
		/** How many the view holds and of what, the unit said to a reader that cannot see where the figure stands. */
		count?: { value: number; unit: string; pressing?: boolean };
	}
</script>

<script lang="ts">
	import { HELD } from '../../styles/surfaces.js';

	let { label, tabs }: { label: string; tabs: readonly PageTab[] } = $props();

	/** A key in a row of keys, as an option of a group is (`toggle.svelte`): on its foot until it is the view one is at. */
	const TAB = `border-border-strong bg-tile shadow-foot hover:bg-tile-hover focus-visible:ring-ring/50 group/tab relative -ml-px inline-flex h-8 items-center gap-1.5 border px-3 font-sans text-sm font-medium whitespace-nowrap outline-none first:ml-0 first:rounded-l-lg last:rounded-r-lg focus-visible:z-10 focus-visible:ring-3 ${HELD}`;
	/** Muted beside a view's name; in the text's own color on the well, where muted would be too faint. */
	const FIGURE = 'text-fg-muted group-aria-[current=page]/tab:text-fg tabular-nums';
	const PRESSING = 'bg-fg text-surface text-2xs rounded-full px-1.5 py-0.5 font-semibold tabular-nums';
</script>

<nav aria-label={label} class="flex">
	{#each tabs as tab (tab.href)}
		<a href={tab.href} class={TAB} aria-current={tab.current ? 'page' : undefined}>
			{tab.label}
			{#if tab.count}
				<span class={tab.count.pressing ? PRESSING : FIGURE}>{tab.count.value.toLocaleString('en-US')}<span class="sr-only"> {tab.count.unit}</span></span>
			{/if}
		</a>
	{/each}
</nav>
