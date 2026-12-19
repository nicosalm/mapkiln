<script lang="ts">
	import ComparePage from '#lib/components/compare/compare-page.svelte';
	import { INKARNATE } from '#lib/components/compare/comparisons.js';
	import { pageTitle } from '#lib/components/site/site.js';
</script>

<svelte:head>
	<title>{pageTitle(INKARNATE.product.path)}</title>
</svelte:head>

<ComparePage comparison={INKARNATE} />
