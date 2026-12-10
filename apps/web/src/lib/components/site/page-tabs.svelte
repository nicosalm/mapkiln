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
	let { label, tabs }: { label: string; tabs: readonly PageTab[] } = $props();

	const TAB =
		'border-input hover:bg-muted aria-[current=page]:bg-muted focus-visible:ring-ring/50 relative -ml-px inline-flex h-8 items-center gap-1.5 border px-3 text-sm font-medium whitespace-nowrap outline-none first:ml-0 first:rounded-l-lg last:rounded-r-lg focus-visible:z-10 focus-visible:ring-3';
	const FIGURE = 'text-fg-muted tabular-nums';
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
