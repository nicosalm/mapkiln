<!--
	A policy of the site (PLAN D92, D98, D131): its name, what it covers set off by a rule and when it
	last changed, in a head band; then its contents in a tile down the left and the text in a reading
	column, each section set off from the last by a line and, for a policy, numbered so it can be
	cited. The policies share it, so they read as one set. Help is set out the same way, and is no
	policy: it says no day it last changed and numbers nothing.
-->
<script lang="ts">
	import { type Snippet, setContext } from 'svelte';
	import { SITE_TEXT, SITE_TITLE } from '../../styles/type.js';
	import { POLICY_SECTIONS } from './policy-sections.js';
	import SectionNav from './section-nav.svelte';
	import SiteBand from './site-band.svelte';

	let {
		title,
		updated,
		sections,
		adapted = false,
		numbered = updated !== undefined,
		intro,
		children,
	}: {
		title: string;
		/** The day a policy last changed, as `2026-12-09`. */
		updated?: string;
		sections: readonly { id: string; label: string }[];
		/** Fitted from the Basecamp open-source policies, whose license asks that it be said. */
		adapted?: boolean;
		/** Whether its sections go by numbers: a policy's do, so one can be cited. */
		numbered?: boolean;
		intro: Snippet;
		children: Snippet;
	} = $props();

	setContext(POLICY_SECTIONS, () => ({ sections, numbered }));

	const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
	const LINK = 'underline decoration-1 underline-offset-4';
	/** The contents' column, wide enough for a section's name on one line, beside a reading column. */
	const CONTENTS_BESIDE = 'lg:grid lg:grid-cols-[14rem_minmax(0,48rem)] lg:items-start lg:gap-x-12';
</script>

<SiteBand tone="raised" dots class="flex flex-col gap-4 py-10">
	<h1 class={SITE_TITLE}>{title}</h1>
	<div class="border-border-strong {SITE_TEXT} flex max-w-2xl flex-col gap-4 border-l-2 pl-5">{@render intro()}</div>
	{#if updated}
		<p class="text-fg-muted">Last updated <time datetime={updated}>{DAY.format(new Date(updated))}</time></p>
	{/if}
</SiteBand>

<SiteBand class="{CONTENTS_BESIDE} py-10">
	<SectionNav {sections} {numbered} />
	<div class="flex flex-col gap-8 [&>section+section]:border-t [&>section+section]:pt-8">
		{@render children()}
		{#if adapted}
			<p class="text-fg-muted border-t pt-6 text-sm">
				Adapted from the <a class={LINK} href="https://github.com/basecamp/policies">Basecamp open-source policies</a> /
				<a class={LINK} href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
			</p>
		{/if}
	</div>
</SiteBand>
