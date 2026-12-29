<!--
	Grant codes in the admin area (PLAN D88): making a batch, and the batches made, a page at a time,
	with one batch's codes to hand out, its deletion and the accounts that redeemed it.
-->
<script lang="ts">
	import { BATCH_PARAM } from '#lib/admin/forms.js';
	import { PAGE_PARAMS } from '#lib/admin/paging.js';
	import BatchRedemptions from '#lib/components/admin/batch-redemptions.svelte';
	import CodeBatchForm from '#lib/components/admin/code-batch-form.svelte';
	import CodeBatches from '#lib/components/admin/code-batches.svelte';
	import Paged from '#lib/components/admin/paged.svelte';
	import { tabTitle } from '#lib/components/site/site.js';
	import { pageHref } from '#lib/paging.js';
	import { PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE } from '#lib/styles/surfaces.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	function batchHref(batch: string): string {
		const params = new URLSearchParams(page.url.searchParams.toString());
		params.set(BATCH_PARAM, batch);
		params.delete(PAGE_PARAMS.redeemed);
		return `?${params}`;
	}
</script>

<svelte:head>
	<title>{tabTitle('Codes', 'Admin panel')}</title>
</svelte:head>

<div class={PAGE_COLUMN}>
	{#if form?.done}<p role="status" class="text-sm">{form.done}</p>{/if}
	{#if form?.refused}<p role="alert" class="text-danger-text text-sm">{form.refused}</p>{/if}
	<!-- Side by side where there is room: the form narrow, the batches beside it with their codes. -->
	<div class="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
	<section aria-labelledby="new-batch" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h2 id="new-batch" class={PANEL_TITLE}>New batch</h2></div>
		<div class={PAGE_PANEL_BODY}>
			<CodeBatchForm labelledBy="new-batch" message={form?.message} />
		</div>
	</section>
	<section aria-labelledby="batches" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h2 id="batches" class={PANEL_TITLE}>Batches ({data.batches.total.toLocaleString('en-US')})</h2></div>
		<div class={PAGE_PANEL_BODY}>
			<Paged
				total={data.batches.total}
				pageIndex={data.pageIndex}
				href={(index) => pageHref(page.url, PAGE_PARAMS.page, index)}
				noun={['batch', 'batches']}
				label="Pages of batches"
				counted={false}
			>
				<CodeBatches batches={data.batches.items} shown={form?.made ?? data.shown} hrefOf={batchHref}>
					{#snippet redeemedBy()}
						<!-- A batch just made has no redemptions, and the one open before it is no longer shown. -->
						{#if data.shown && !form?.made}
							<section aria-labelledby="redeemed-by" class="flex flex-col gap-2">
								<h4 id="redeemed-by" class="font-semibold">Redeemed by</h4>
								<Paged
									total={data.shown.redemptions.total}
									pageIndex={data.shown.redeemedIndex}
									href={(index) => pageHref(page.url, PAGE_PARAMS.redeemed, index)}
									noun={['account', 'accounts']}
									label="Pages of redemptions"
								>
									<BatchRedemptions redemptions={data.shown.redemptions.items} />
								</Paged>
							</section>
						{/if}
					{/snippet}
				</CodeBatches>
			</Paged>
		</div>
	</section>
	</div>
</div>
