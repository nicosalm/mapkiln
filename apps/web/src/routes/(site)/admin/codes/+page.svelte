<!--
	Grant codes in the admin area (PLAN D88): making a batch, and the batches made, a page at a time,
	with one batch's codes to hand out.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { BATCH_PARAM } from '#lib/admin/forms.js';
	import { PAGE_PARAMS } from '#lib/admin/paging.js';
	import CodeBatchForm from '#lib/components/admin/code-batch-form.svelte';
	import CodeBatches from '#lib/components/admin/code-batches.svelte';
	import Pager from '#lib/components/admin/pager.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import { pageHref } from '#lib/paging.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const H2 = 'text-2xl font-semibold tracking-tight';
	const SECTION = 'grid gap-6 rounded-md p-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16';

	function batchHref(batch: string): string {
		const params = new URLSearchParams(page.url.searchParams.toString());
		params.set(BATCH_PARAM, batch);
		return `?${params}`;
	}
</script>

<svelte:head>
	<title>Codes · Admin · {SITE.name}</title>
</svelte:head>

<div class="{SITE_COLUMN} flex flex-col gap-12 py-10">
	<section aria-labelledby="new-batch" class={SECTION}>
		<div class="flex flex-col gap-2">
			<h2 id="new-batch" class={H2}>New batch</h2>
			<p class="text-fg-muted">People redeem a code in their account settings, or at {SITE.domain}/redeem/ followed by the code.</p>
		</div>
		<CodeBatchForm labelledBy="new-batch" message={form?.message} />
	</section>
	<section aria-labelledby="batches" class={SECTION}>
		<h2 id="batches" class={H2}>Batches</h2>
		<div class="flex flex-col gap-4">
			<CodeBatches batches={data.batches.items} shown={form?.made ?? data.shown} hrefOf={batchHref} />
			{#if data.batches.total > 0}
				<Pager
					total={data.batches.total}
					pageIndex={data.pageIndex}
					href={(index) => pageHref(page.url, PAGE_PARAMS.page, index)}
					noun={['batch', 'batches']}
					label="Pages of batches"
				/>
			{/if}
		</div>
	</section>
</div>
