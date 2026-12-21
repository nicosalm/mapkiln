<!--
	A policy of the site (PLAN D92, D98, D131): its name and summary in a head band; then its
	contents in a tile down the left and the text in a reading column, each section set off from the
	last by a line and, for a policy, numbered so it can be cited, with the day it last changed at
	the end. The policies share it, so they read as one set. Help is set out the same way, and is no
	policy: it says no day it last changed and numbers nothing.
-->
<script lang="ts">
	import { type Snippet, setContext } from 'svelte';
	import { POLICY_SECTIONS, POLICY_TEXT } from './policy-sections.js';
	import SectionNav from './section-nav.svelte';
	import SiteBand from './site-band.svelte';
	import SiteHead from './site-head.svelte';

	let {
		title,
		summary,
		updated,
		sections,
		adapted = false,
		numbered = updated !== undefined,
		preamble,
		emblem,
		children,
	}: {
		title: string;
		/** What the page holds, as its public page's words say it: two lines in the head. */
		summary: string;
		/** The day a policy last changed, as `2026-12-09`. */
		updated?: string;
		sections: readonly { id: string; label: string }[];
		/** Fitted from the Basecamp open-source policies, whose license asks that it be said. */
		adapted?: boolean;
		/** Whether its sections go by numbers: a policy's do, so one can be cited. */
		numbered?: boolean;
		/** Text that applies to the whole policy, set before its first section. */
		preamble?: Snippet;
		/** A picture at the end of the head. */
		emblem?: Snippet;
		children: Snippet;
	} = $props();

	setContext(POLICY_SECTIONS, () => ({ sections, numbered }));

	const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
	const LINK = 'underline decoration-1 underline-offset-4';
	/** The contents' column, wide enough for a section's name on one line, beside a reading column. */
	const CONTENTS_BESIDE = 'lg:grid lg:grid-cols-[14rem_minmax(0,48rem)] lg:items-start lg:gap-x-12';
	/** The head as wide as the contents and the reading column with the gap between them, so what ends it stands over the text's edge. */
	const HEAD_WIDTH = 'max-w-[65rem]';
</script>

<SiteHead {title} {summary} width={HEAD_WIDTH} {emblem} />

<SiteBand class="{CONTENTS_BESIDE} py-10">
	<SectionNav {sections} {numbered} />
	<div class="flex flex-col gap-8 [&>*+section]:border-t [&>*+section]:pt-8">
		{#if preamble}
			<div class="{POLICY_TEXT} flex flex-col gap-3">{@render preamble()}</div>
		{/if}
		{@render children()}
		{#if updated || adapted}
			<div class="text-fg-muted flex flex-col gap-1 border-t pt-6 text-sm">
				{#if updated}
					<p>Last updated <time datetime={updated}>{DAY.format(new Date(updated))}</time></p>
				{/if}
				{#if adapted}
					<p>
						Adapted from the <a class={LINK} href="https://github.com/basecamp/policies">Basecamp open-source policies</a> /
						<a class={LINK} href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
					</p>
				{/if}
			</div>
		{/if}
	</div>
</SiteBand>
