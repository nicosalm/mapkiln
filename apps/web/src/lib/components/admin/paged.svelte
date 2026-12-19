<!--
	A list of the admin area a page at a time (DATA_MODEL §5), with its pager over it and, where it
	runs to more than one page, under it too, so the next page is at hand from either end. Every
	paged list of the admin area stands in this, so each pages the same way.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ADMIN_PAGE_ROWS } from '../../admin/paging';
	import Pager from './pager.svelte';

	let {
		total,
		pageIndex,
		href,
		noun,
		label,
		counted = true,
		children,
	}: {
		total: number;
		pageIndex: number;
		href: (pageIndex: number) => string;
		noun: readonly [string, string];
		/** Names the pages to assistive technology; the pager at the end is named apart from it. */
		label: string;
		/** Whether the pager says how many there are where they fit one page; not where the panel's heading does. */
		counted?: boolean;
		children: Snippet;
	} = $props();

	const pages = $derived(Math.ceil(total / ADMIN_PAGE_ROWS));
</script>

<div class="flex flex-col gap-4">
	{#if total > 0 && (counted || pages > 1)}<Pager {total} {pageIndex} {href} {noun} {label} />{/if}
	{@render children()}
	{#if pages > 1}<Pager {total} {pageIndex} {href} {noun} label="{label}, at the end" />{/if}
</div>
