<!--
	The gallery's flags in the admin area (PLAN D86, D92, D130): the worlds flagged and not yet
	reviewed, the accounts reported, and the worlds taken down, each a page at a time. Any world is
	taken down here by its link.
-->
<script lang="ts">
	import { TAKE_DOWN_SAYS, WORLD_FORM } from '#lib/admin/forms.js';
	import { PAGE_PARAMS } from '#lib/admin/paging.js';
	import FlaggedWorlds from '#lib/components/admin/flagged-worlds.svelte';
	import Paged from '#lib/components/admin/paged.svelte';
	import ReasonAction from '#lib/components/admin/reason-action.svelte';
	import ReportedAccounts from '#lib/components/admin/reported-accounts.svelte';
	import TakenDownWorlds from '#lib/components/admin/taken-down-worlds.svelte';
	import { tabTitle } from '#lib/components/site/site.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { pageHref } from '#lib/paging.js';
	import { PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE } from '#lib/styles/surfaces.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{tabTitle('Flags', 'Admin panel')}</title>
</svelte:head>

<div class={PAGE_COLUMN}>
	{#if form?.done}<p role="status" class="text-sm">{form.done}</p>{/if}
	{#if form?.message}<p role="alert" class="text-danger-text text-sm">{form.message}</p>{/if}
	<section aria-labelledby="flagged" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h2 id="flagged" class={PANEL_TITLE}>Waiting for review ({data.flagged.total.toLocaleString('en-US')})</h2></div>
		<div class={PAGE_PANEL_BODY}>
			<Paged
				total={data.flagged.total}
				pageIndex={data.flaggedPage}
				href={(index) => pageHref(page.url, PAGE_PARAMS.page, index)}
				noun={['flagged world', 'flagged worlds']}
				label="Pages of flagged worlds"
				counted={false}
			>
				<FlaggedWorlds worlds={data.flagged.items} />
			</Paged>
		</div>
	</section>
	<section aria-labelledby="reported" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h2 id="reported" class={PANEL_TITLE}>Accounts reported ({data.reported.total.toLocaleString('en-US')})</h2></div>
		<div class={PAGE_PANEL_BODY}>
			<Paged
				total={data.reported.total}
				pageIndex={data.reportedPage}
				href={(index) => pageHref(page.url, PAGE_PARAMS.reported, index)}
				noun={['reported account', 'reported accounts']}
				label="Pages of reported accounts"
				counted={false}
			>
				<ReportedAccounts accounts={data.reported.items} />
			</Paged>
		</div>
	</section>
	<section aria-labelledby="taken-down" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}>
			<h2 id="taken-down" class={PANEL_TITLE}>Taken down ({data.takenDown.total.toLocaleString('en-US')})</h2>
			<!-- For a complaint that came by email, about a world nobody may have flagged. -->
			<ReasonAction label="Take down a world" title="Take down a world" says={TAKE_DOWN_SAYS} action="?/takeDown" fields={{}} destructive>
				{#snippet extra()}
					<div class="flex flex-col gap-1.5">
						<label for="take-down-link" class="text-sm font-medium">World link</label>
						<Input id="take-down-link" name={WORLD_FORM.link} required autocomplete="off" />
					</div>
				{/snippet}
			</ReasonAction>
		</div>
		<div class={PAGE_PANEL_BODY}>
			<Paged
				total={data.takenDown.total}
				pageIndex={data.takenDownPage}
				href={(index) => pageHref(page.url, PAGE_PARAMS.takenDown, index)}
				noun={['world taken down', 'worlds taken down']}
				label="Pages of worlds taken down"
				counted={false}
			>
				<TakenDownWorlds worlds={data.takenDown.items} />
			</Paged>
		</div>
	</section>
</div>
