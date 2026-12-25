<!--
	About (PLAN D98): who makes MapKiln and why, in Nico's words, under the same head as the
	site's other pages.
-->
<script lang="ts">
	import InkSprite from '#lib/components/brand/ink-sprite.svelte';
	import { VISTA } from '#lib/components/brand/scenes/vista.js';
	import { ABOUT_PATH, PUBLIC_PAGE_WORDS, pageTitle } from '#lib/components/site/site.js';
	import SiteBand from '#lib/components/site/site-band.svelte';
	import SiteHead from '#lib/components/site/site-head.svelte';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import { SITE_TEXT } from '#lib/styles/type.js';
</script>

<svelte:head>
	<title>{pageTitle(ABOUT_PATH)}</title>
</svelte:head>

<SiteHead title="About" summary={PUBLIC_PAGE_WORDS[ABOUT_PATH].summary}>
	{#snippet scene()}<InkSprite rows={VISTA} />{/snippet}
</SiteHead>

<SiteBand class="py-10">
	<div class="{SITE_TEXT} flex max-w-3xl flex-col gap-3">
		<TodoNote>To do: the About page, and its summary in site.ts, which heads it and is what a search result shows.</TodoNote>
	</div>
</SiteBand>
