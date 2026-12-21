<!--
	Shown in place of a page that could not be, in the site's frame: one that does not exist, at
	whatever address (the admin area's among them, to anyone but an admin, PLAN D45), one that was
	refused with its reason, or one that failed. It says itself that it is not to be listed: it can
	stand at an address the server lets be listed (PLAN D94), when that page fails in the browser.
-->
<script lang="ts">
	import InkSprite from '#lib/components/brand/ink-sprite.svelte';
	import { SHIP } from '#lib/components/brand/scenes/ship.js';
	import { tabTitle, WORLDS_PATH } from '#lib/components/site/site.js';
	import SiteFrame from '#lib/components/site/site-frame.svelte';
	import SparsePage from '#lib/components/site/sparse-page.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { SITE_TITLE } from '#lib/styles/type.js';
	import { page } from '$app/state';

	const NOT_FOUND = 404;
	/** From here up the fault is the site's, and its own word for it says nothing of use. */
	const SERVER_FAULT = 500;

	const title = $derived(page.status === NOT_FOUND ? 'Page not found' : 'This page could not be shown');
	const why = $derived.by(() => {
		if (page.status === NOT_FOUND) return 'There is no page at this address.';
		if (page.status >= SERVER_FAULT || !page.error?.message) return 'Something went wrong. Reload the page to try again.';
		return page.error.message;
	});
</script>

<svelte:head>
	<title>{tabTitle(title)}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#snippet ship()}<InkSprite rows={SHIP} />{/snippet}

<SiteFrame>
	<SparsePage scene={page.status === NOT_FOUND ? ship : undefined}>
		<h1 class={SITE_TITLE}>{title}</h1>
		<p class="text-fg text-lg leading-relaxed text-pretty">{why}</p>
		<div class="flex flex-wrap gap-3">
			<Button href="/">Go to the home page</Button>
			<Button href={WORLDS_PATH} variant="outline">Your worlds</Button>
		</div>
	</SparsePage>
</SiteFrame>
