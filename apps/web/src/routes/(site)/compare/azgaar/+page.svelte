<script lang="ts">
	import ComparePage from '#lib/components/compare/compare-page.svelte';
	import { AZGAAR } from '#lib/components/compare/comparisons.js';
	import { pageTitle } from '#lib/components/site/site.js';
</script>

<svelte:head>
	<title>{pageTitle(AZGAAR.product.path)}</title>
</svelte:head>

<ComparePage comparison={AZGAAR} />
