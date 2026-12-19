<!--
	The contents of a long page (PLAN D115, D131): a tile down its left, headed Contents, whose
	sections each lead to their heading, by the heading's id, numbered where the page numbers them.
	The one the page is at is held down: the one read as the page scrolls, or the one just chosen.
	It stays put under the bar as the page scrolls. Where the page is too narrow for a column beside
	it, a bar under the site's names the section one is in and opens the list.
-->
<script lang="ts">
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import { BAR_HEIGHT_TOP, BELOW_BAR, HELD, PAGE_CARD } from '../../styles/surfaces.js';
	import * as DropdownMenu from '../ui/dropdown-menu/index.js';

	let {
		sections,
		label = 'Contents',
		numbered = false,
	}: {
		sections: readonly { id: string; label: string }[];
		label?: string;
		/** Each section by its number, as a policy's are, so a section can be cited. */
		numbered?: boolean;
	} = $props();

	/**
	 * A section is the one read once its top has come this near the window's top: under the bar,
	 * with room for where a jump to its heading stops.
	 */
	const READING_LINE_PX = 96;
	/** A scroll within this of its end counts as the end, whatever a zoomed page rounds to. */
	const END_SLACK_PX = 1;

	let at = $state<string>();
	const current = $derived(at ?? sections[0]?.id);

	/** A section whole: what its heading heads. */
	const topOf = (id: string) => {
		const heading = document.getElementById(id);
		return (heading?.closest('section') ?? heading)?.getBoundingClientRect().top;
	};

	/** The section last chosen from the list, while the page stands at its end. */
	let chosen: string | undefined;

	/**
	 * The last section to have reached the reading line. At the page's end those below the line
	 * never reach it: there the one chosen from the list is marked, or the last of all.
	 */
	function read(scroller: Element | null) {
		const reached = sections.filter((section) => (topOf(section.id) ?? Infinity) <= READING_LINE_PX);
		const atEnd =
			scroller !== null &&
			scroller.scrollTop > 0 &&
			scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - END_SLACK_PX;
		if (!atEnd) chosen = undefined;
		at = atEnd ? (chosen ?? sections.at(-1)?.id) : reached.at(-1)?.id;
	}

	/** A section chosen from the list is the one marked, wherever the jump to it stops. */
	function choose(id: string) {
		chosen = id;
		at = id;
	}

	$effect(() => {
		// Whatever holds the page scrolls, the window or a frame inside it: a scroll does not bubble, so it is caught on its way down.
		const onScroll = (event: Event) =>
			read(event.target instanceof Element ? event.target : document.scrollingElement);
		document.addEventListener('scroll', onScroll, { capture: true, passive: true });
		read(null);
		return () => document.removeEventListener('scroll', onScroll, { capture: true });
	});

	const LINK = `text-fg-muted hover:bg-muted hover:text-fg held:text-fg focus-visible:ring-focus-ring/50 flex rounded-md px-2.5 py-1.5 font-medium outline-none focus-visible:ring-3 ${HELD}`;
	const NUMBER = 'w-6 shrink-0 tabular-nums';
	const currentLabel = $derived(sections.find((section) => section.id === current)?.label);
</script>

{#snippet entry(section: { id: string; label: string }, index: number)}
	{#if numbered}<span class={NUMBER}>{index + 1}.</span>{' '}{/if}{section.label}
{/snippet}

<nav aria-label={label} class="{BELOW_BAR} {PAGE_CARD} sticky overflow-hidden font-sans text-sm max-lg:hidden">
	<p class="bg-surface border-b px-3 py-2 font-semibold" aria-hidden="true">{label}</p>
	<div class="flex flex-col gap-0.5 p-1.5">
		{#each sections as section, index (section.id)}
			<a href="#{section.id}" class={LINK} aria-current={current === section.id ? 'location' : undefined} onclick={() => choose(section.id)}>
				{@render entry(section, index)}
			</a>
		{/each}
	</div>
</nav>

<!-- Where the page is too narrow for the list beside it: the section one is in, in a bar under the site's, that opens the list. -->
<div class="bg-surface-sunken {BAR_HEIGHT_TOP} sticky z-10 -mx-6 mb-6 border-b px-6 py-2 font-sans lg:hidden">
	<DropdownMenu.Root>
		<DropdownMenu.Trigger class="flex w-full items-center justify-between gap-2 text-sm font-medium">
			<span class="truncate"><span class="text-fg-muted">{label}</span> {currentLabel}</span>
			<ChevronDownIcon class="size-4 shrink-0" />
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="start" class="w-[calc(100vw-3rem)]">
			{#each sections as section, index (section.id)}
				<DropdownMenu.Item
					onSelect={() => {
						choose(section.id);
						document.getElementById(section.id)?.scrollIntoView();
					}}
				>
					{@render entry(section, index)}
				</DropdownMenu.Item>
			{/each}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</div>
