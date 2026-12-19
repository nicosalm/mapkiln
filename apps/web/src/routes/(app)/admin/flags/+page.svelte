<!--
	The gallery's flags in the admin area (PLAN D86, D92, D130): the worlds flagged and not yet
	reviewed, the accounts reported, and the worlds taken down, each a page at a time.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { PAGE_PARAMS } from '#lib/admin/paging.js';
	import FlaggedWorlds from '#lib/components/admin/flagged-worlds.svelte';
	import Pager from '#lib/components/admin/pager.svelte';
	import ReportedAccounts from '#lib/components/admin/reported-accounts.svelte';
	import TakenDownWorlds from '#lib/components/admin/taken-down-worlds.svelte';
	import { pageHref } from '#lib/paging.js';
	import { PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE } from '#lib/styles/surfaces.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

</script>

<svelte:head>
	<title>Flags · Admin · {SITE.name}</title>
</svelte:head>

<div class={PAGE_COLUMN}>
	{#if form?.done}<p role="status" class="text-sm">{form.done}</p>{/if}
	{#if form?.message}<p role="alert" class="text-danger-text text-sm">{form.message}</p>{/if}
	<section aria-labelledby="flagged" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h2 id="flagged" class={PANEL_TITLE}>Waiting for review</h2></div>
		<div class={PAGE_PANEL_BODY}>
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
	<section aria-labelledby="reported" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h2 id="reported" class={PANEL_TITLE}>Accounts reported</h2></div>
		<div class={PAGE_PANEL_BODY}>
			<ReportedAccounts accounts={data.reported.items} />
			{#if data.reported.total > 0}
				<Pager
					total={data.reported.total}
					pageIndex={data.reportedPage}
					href={(index) => pageHref(page.url, PAGE_PARAMS.reported, index)}
					noun={['reported account', 'reported accounts']}
					label="Pages of reported accounts"
				/>
			{/if}
		</div>
	</section>
	<section aria-labelledby="taken-down" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h2 id="taken-down" class={PANEL_TITLE}>Taken down</h2></div>
		<div class={PAGE_PANEL_BODY}>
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
