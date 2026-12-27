<!--
	The frame every Details page stands in, a named thing's (PLAN D139) and the world's own (D164): over the
	middle of the canvas, headed by its title on a ground of its own color, with a map border's ticks
	along its foot. Under the head are the page's main column and, beside it where there is room, a
	narrower one for facts. What the page has `first` heads the narrower column, or the whole page where
	there is room for one column alone. The buttons that have no tile of their own take the title's color.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { DETAILS_DOCK, PANEL, PANEL_HEADER } from '../styles/surfaces.js';

	let {
		label,
		kind,
		ground,
		ink,
		ring,
		title,
		actions,
		icons,
		whole,
		first,
		main,
		side,
		onescape,
		ref = $bindable(),
	}: {
		/** What the page is called to a screen reader. */
		label: string;
		/** What it is of, over the title: "Realm". */
		kind: string;
		/** The color its head stands on, and that of its title. */
		ground: string;
		ink: string;
		/** The color of the keyboard's ring in the head, where the usual one could be lost on the ground. */
		ring?: string;
		title: Snippet;
		/** The head's buttons, and after them those drawn as icons alone. */
		actions?: Snippet;
		icons: Snippet;
		/** What takes the whole page under its head, in place of its two columns. */
		whole?: Snippet;
		first?: Snippet;
		main: Snippet;
		side: Snippet;
		/** Escape was pressed on the page, in one of its fields as well. */
		onescape: () => void;
		ref?: HTMLElement;
	} = $props();

	function onkeydown(event: KeyboardEvent): void {
		// While a letter is composed, Escape gives that up.
		if (event.key !== 'Escape' || event.isComposing) return;
		event.stopPropagation();
		onescape();
	}
</script>

<div class={DETAILS_DOCK}>
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<section bind:this={ref} aria-label={label} class="{PANEL} @container/details w-full" {onkeydown}>
		<!-- In a narrow panel the title moves to its own row below the buttons, where there are any beside the icons. -->
		<div class={[PANEL_HEADER, 'relative min-h-28 gap-x-4 gap-y-2 border-b-0 pt-4 pb-5.5 pl-6', actions && 'flex-wrap @xl/details:flex-nowrap']} style:background-color={ground}>
			<div class="bg-neatline border-fg absolute inset-x-0 bottom-0 h-1.5 border-y" aria-hidden="true"></div>
			<div class={['flex min-w-0 flex-col gap-0.5', actions && 'order-last basis-full @xl/details:order-none @xl/details:basis-auto']} style:color={ink}>
				<span class="text-xs">{kind}</span>
				{@render title()}
			</div>
			<div class="ml-auto flex shrink-0 items-center gap-2" style:--focus-ring={ring}>
				{@render actions?.()}
				<div class="flex items-center gap-2" style:color={ink}>{@render icons()}</div>
			</div>
		</div>
		{#if whole}
			{@render whole()}
		{:else}
			<!--
				Two columns where the panel has room for both, by its own width, not the window's: the main one
				at most as wide as text reads well (about 75 characters a line), the other taking the rest, so
				the margins either side match.
			-->
			<div class="@container min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
				<div class="grid content-start gap-10 p-6 @2xl:grid-cols-[minmax(0,42rem)_minmax(19rem,1fr)] @2xl:grid-rows-[auto_1fr] @2xl:gap-y-4">
					{#if first}<div class="min-w-0 @2xl:col-start-2">{@render first()}</div>{/if}
					<div class="flex min-w-0 flex-col gap-10 @2xl:col-start-1 @2xl:row-span-2 @2xl:row-start-1">{@render main()}</div>
					<div class="flex min-w-0 flex-col gap-4 self-start @2xl:col-start-2">{@render side()}</div>
				</div>
			</div>
		{/if}
	</section>
</div>
