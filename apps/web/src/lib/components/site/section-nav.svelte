<!--
	The sections of a long page, down its left (PLAN D115): each leads to its section's heading, by
	the heading's id, and the one the page is at is marked: the one read as the page scrolls, or the
	one just chosen. It stays put under the bar as the page scrolls, and is left out where the page
	is too narrow for a column beside it.
-->
<script lang="ts">
	import { BELOW_BAR } from '../../styles/surfaces.js';

	let { sections, label = 'Sections' }: { sections: readonly { id: string; label: string }[]; label?: string } = $props();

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

	const LINK =
		'text-fg-muted hover:bg-muted hover:text-fg aria-[current=location]:bg-muted aria-[current=location]:text-fg focus-visible:ring-focus-ring/50 rounded-md px-2.5 py-1.5 font-medium outline-none focus-visible:ring-3';
</script>

<nav aria-label={label} class="{BELOW_BAR} sticky flex flex-col gap-0.5 text-sm max-lg:hidden">
	{#each sections as section (section.id)}
		<a href="#{section.id}" class={LINK} aria-current={current === section.id ? 'location' : undefined} onclick={() => choose(section.id)}>{section.label}</a>
	{/each}
</nav>
