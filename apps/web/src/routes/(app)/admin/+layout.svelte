<!--
	The admin area (PLAN D43): every page of it under the area's name, with its tabs at the head's
	other end.
-->
<script lang="ts">
	import AdminNav from '#lib/components/admin/admin-nav.svelte';
	import PageHead from '#lib/components/site/page-head.svelte';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<PageHead title="Admin panel">
	{#snippet actions()}
		<AdminNav path={page.url.pathname} waiting={data.waitingFlags} />
	{/snippet}
</PageHead>

{@render children()}
