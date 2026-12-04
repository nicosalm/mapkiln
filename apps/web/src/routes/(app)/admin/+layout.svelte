<!--
	The admin area (PLAN D43): the editor's bar over every page, the area's tabs in its middle, kept
	out of search engines.
-->
<script lang="ts">
	import AdminNav from '#lib/components/admin/admin-nav.svelte';
	import AppBar from '#lib/components/app/app-bar.svelte';
	import { WORLDS_PATH } from '#lib/components/site/site.js';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<svelte:head>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppBar title="Admin" up={{ href: WORLDS_PATH, label: 'Your worlds' }}>
	{#snippet center()}
		<AdminNav path={page.url.pathname} waiting={data.waitingFlags} />
	{/snippet}
</AppBar>

{@render children()}
