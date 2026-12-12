<!--
	A policy of the site (PLAN D92, D98): its name, what it covers and when it last changed, its
	sections listed down the left as Account lists its own, and the text in a reading column. The
	policies share it, so they read as one set. Help is set out the same way, and is no policy: it
	says no day it last changed.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SECTIONED } from '../../styles/surfaces.js';
	import { SITE_TEXT } from '../../styles/type.js';
	import SectionNav from './section-nav.svelte';
	import { SITE_COLUMN } from './site.js';

	let {
		title,
		updated,
		sections,
		adapted = false,
		intro,
		children,
	}: {
		title: string;
		/** The day a policy last changed, as `2026-12-09`. */
		updated?: string;
		sections: readonly { id: string; label: string }[];
		/** Fitted from the Basecamp open-source policies, whose license asks that it be said. */
		adapted?: boolean;
		intro: Snippet;
		children: Snippet;
	} = $props();

	const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
	const LINK = 'underline decoration-1 underline-offset-4';
</script>

<section class="{SITE_COLUMN} flex flex-col gap-6 pt-16 sm:pt-24">
	<h1 class="text-5xl leading-none font-semibold tracking-tight sm:text-7xl">{title}</h1>
	<div class="{SITE_TEXT} flex max-w-2xl flex-col gap-4">{@render intro()}</div>
	{#if updated}
		<p class="text-fg-muted">Last updated <time datetime={updated}>{DAY.format(new Date(updated))}</time></p>
	{/if}
</section>

<div class="{SITE_COLUMN} {SECTIONED} py-20">
	<SectionNav {sections} />
	<div class="flex flex-col gap-16">
		{@render children()}
		{#if adapted}
			<p class="text-fg-muted text-sm">
				Adapted from the <a class={LINK} href="https://github.com/basecamp/policies">Basecamp open-source policies</a> /
				<a class={LINK} href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
			</p>
		{/if}
	</div>
</div>
