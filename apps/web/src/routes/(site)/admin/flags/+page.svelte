<!--
	The gallery's flags in the admin area (PLAN D86, D92): the worlds flagged and not yet reviewed,
	and those taken down. Reading this page is kept in the audit log, as is every action on it.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import FlaggedWorlds from '#lib/components/admin/flagged-worlds.svelte';
	import TakenDownWorlds from '#lib/components/admin/taken-down-worlds.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const H2 = 'text-2xl font-semibold tracking-tight';
	const SECTION = 'grid gap-6 rounded-md p-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16';
</script>

<svelte:head>
	<title>Flags · Admin · {SITE.name}</title>
</svelte:head>

<section class="{SITE_COLUMN} flex flex-col gap-3 pt-16 sm:pt-20">
	<a href="/admin" class="text-fg-muted self-start text-sm underline underline-offset-2">All accounts</a>
	<h1 class="text-5xl leading-none font-semibold tracking-tight">Flags</h1>
	<p class="text-fg-muted">Worlds in the gallery that people flagged, and those taken down.</p>
	{#if form?.done}<p role="status">{form.done}</p>{/if}
	{#if form?.message}<p role="alert" class="text-danger-text">{form.message}</p>{/if}
</section>

<div class="{SITE_COLUMN} flex flex-col gap-12 py-12">
	<section aria-labelledby="flagged" class={SECTION}>
		<h2 id="flagged" class={H2}>Waiting</h2>
		<FlaggedWorlds worlds={data.flagged} />
	</section>
	<section aria-labelledby="taken-down" class={SECTION}>
		<h2 id="taken-down" class={H2}>Taken down</h2>
		<TakenDownWorlds worlds={data.takenDown} />
	</section>
</div>
