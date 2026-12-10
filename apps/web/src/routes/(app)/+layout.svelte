<!--
	The app's pages outside the editor, Your worlds, Account and Admin (PLAN D108, D115): under the
	bar every page has, set in the interface's face and at the editor's sizes, with no footer.
-->
<script lang="ts">
	import SiteFrame from '#lib/components/site/site-frame.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<SiteFrame family="app">
	{@render children()}
</SiteFrame>
