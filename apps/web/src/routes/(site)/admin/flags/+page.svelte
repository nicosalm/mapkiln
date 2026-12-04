<!--
	The gallery's flags in the admin area (PLAN D86, D92): the worlds flagged and not yet reviewed,
	and those taken down, each a page at a time.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { PAGE_PARAMS } from '#lib/admin/paging.js';
	import FlaggedWorlds from '#lib/components/admin/flagged-worlds.svelte';
	import Pager from '#lib/components/admin/pager.svelte';
	import TakenDownWorlds from '#lib/components/admin/taken-down-worlds.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import { pageHref } from '#lib/paging.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const H2 = 'text-2xl font-semibold tracking-tight';
	const SECTION = 'grid gap-6 rounded-md p-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16';
</script>

<svelte:head>
	<title>Flags · Admin · {SITE.name}</title>
</svelte:head>

<div class="{SITE_COLUMN} flex flex-col gap-12 py-10">
	{#if form?.done}<p role="status">{form.done}</p>{/if}
	{#if form?.message}<p role="alert" class="text-danger-text">{form.message}</p>{/if}
	<section aria-labelledby="flagged" class={SECTION}>
		<h2 id="flagged" class={H2}>Waiting for review</h2>
		<div class="flex flex-col gap-4">
			<FlaggedWorlds worlds={data.flagged.items} />
			{#if data.flagged.total > 0}
				<Pager
					total={data.flagged.total}
					pageIndex={data.flaggedPage}
					href={(index) => pageHref(page.url, PAGE_PARAMS.page, index)}
					noun={['flagged world', 'flagged worlds']}
					label="Pages of flagged worlds"
				/>
			{/if}
		</div>
	</section>
	<section aria-labelledby="taken-down" class={SECTION}>
		<h2 id="taken-down" class={H2}>Taken down</h2>
		<div class="flex flex-col gap-4">
			<TakenDownWorlds worlds={data.takenDown.items} />
			{#if data.takenDown.total > 0}
				<Pager
					total={data.takenDown.total}
					pageIndex={data.takenDownPage}
					href={(index) => pageHref(page.url, PAGE_PARAMS.takenDown, index)}
					noun={['world taken down', 'worlds taken down']}
					label="Pages of worlds taken down"
				/>
			{/if}
		</div>
	</section>
</div>
