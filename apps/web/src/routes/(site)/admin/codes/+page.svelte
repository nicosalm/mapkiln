<!--
	Grant codes in the admin area (PLAN D88): making a batch, and the batches made. Reading this
	page is kept in the audit log, as is every batch made.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import CodeBatches from '#lib/components/admin/code-batches.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const H2 = 'text-2xl font-semibold tracking-tight';
	const SECTION = 'grid gap-6 rounded-md p-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16';
</script>

<svelte:head>
	<title>Codes · Admin · {SITE.name}</title>
</svelte:head>

<section class="{SITE_COLUMN} flex flex-col gap-3 pt-16 sm:pt-20">
	<a href="/admin" class="text-fg-muted self-start text-sm underline underline-offset-2">All accounts</a>
	<h1 class="text-5xl leading-none font-semibold tracking-tight">Codes</h1>
	<p class="text-fg-muted">Each code gives one account a tier, once. A batch is made for one purpose.</p>
</section>

<div class="{SITE_COLUMN} flex flex-col gap-12 py-12">
	<section aria-labelledby="batches" class={SECTION}>
		<h2 id="batches" class={H2}>Batches</h2>
		<CodeBatches batches={data.batches} shown={form?.made ?? data.shown} message={form?.message} />
	</section>
</div>
