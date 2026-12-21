<!--
	About (PLAN D98): who makes MapKiln and why, in Nico's words, under the same head as the
	site's other pages.
-->
<script lang="ts">
	import { ABOUT_PATH, PUBLIC_PAGE_WORDS, pageTitle } from '#lib/components/site/site.js';
	import SiteBand from '#lib/components/site/site-band.svelte';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import { SITE_TEXT, SITE_TITLE } from '#lib/styles/type.js';
</script>

<svelte:head>
	<title>{pageTitle(ABOUT_PATH)}</title>
</svelte:head>

<SiteBand tone="raised" dots class="flex flex-col gap-3 py-10">
	<h1 class={SITE_TITLE}>About</h1>
	<p class="{SITE_TEXT} max-w-2xl">{PUBLIC_PAGE_WORDS[ABOUT_PATH].summary}</p>
</SiteBand>

<SiteBand class="py-10">
	<div class="{SITE_TEXT} flex max-w-3xl flex-col gap-3">
		<TodoNote>Nico: the About page, and its summary in site.ts, which heads it and is what a search result shows.</TodoNote>
	</div>
</SiteBand>
