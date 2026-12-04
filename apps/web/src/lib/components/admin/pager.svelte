<!--
	Where a list of the admin area stands (DATA_MODEL §5): which of how many rows it shows, and the
	pages either side. A list that fits on one page says only how many it holds.
-->
<script lang="ts">
	import { ADMIN_PAGE_ROWS } from '../../admin/paging';
	import { Button } from '../ui/button/index.js';

	let {
		total,
		pageIndex,
		href,
		noun,
		label,
	}: {
		total: number;
		pageIndex: number;
		/** The address of a page of this list. */
		href: (pageIndex: number) => string;
		/** What the list holds, one and many: `['account', 'accounts']`. */
		noun: readonly [string, string];
		/** Names the pages to assistive technology. */
		label: string;
	} = $props();

	const pages = $derived(Math.ceil(total / ADMIN_PAGE_ROWS));
	const first = $derived(pageIndex * ADMIN_PAGE_ROWS + 1);
	const last = $derived(Math.min(total, (pageIndex + 1) * ADMIN_PAGE_ROWS));
	const count = (value: number) => value.toLocaleString('en-US');
</script>

<div class="flex flex-wrap items-center justify-between gap-3">
	<p class="text-fg-muted text-sm tabular-nums">
		{#if pages <= 1}
			{count(total)} {total === 1 ? noun[0] : noun[1]}
		{:else if first > total}
			Past the last page of {count(total)} {noun[1]}
		{:else}
			{count(first)}–{count(last)} of {count(total)} {noun[1]}
		{/if}
	</p>
	{#if pages > 1}
		<nav aria-label={label} class="flex gap-2">
			<!-- From past the end, Previous leads to the last page. -->
			{#if pageIndex > 0}<Button variant="outline" size="sm" href={href(Math.min(pageIndex, pages) - 1)}>Previous</Button>{/if}
			{#if last < total}<Button variant="outline" size="sm" href={href(pageIndex + 1)}>Next</Button>{/if}
		</nav>
	{/if}
</div>
