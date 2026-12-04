<!--
	The admin area (PLAN D43): the site's own frame, kept out of search engines, with one heading and
	the area's tabs over every page.
-->
<script lang="ts">
	import AdminNav from '#lib/components/admin/admin-nav.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<svelte:head>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="{SITE_COLUMN} flex flex-col gap-6 pt-16 sm:pt-20">
	<div class="flex flex-col gap-3">
		<h1 class="text-5xl leading-none font-semibold tracking-tight">Admin</h1>
		<p class="text-fg-muted">Everything you look at or change here is recorded in the audit log.</p>
	</div>
	<AdminNav path={page.url.pathname} waiting={data.waitingFlags} />
</div>

{@render children()}
