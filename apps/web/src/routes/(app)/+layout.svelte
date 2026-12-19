<!--
	The app's pages outside the editor, Your worlds, Account and Admin (PLAN D108, D115): under the
	bar every page has, set in the interface's face and at the editor's sizes; Your worlds and the
	admin area end in the site's footer.
-->
<script lang="ts">
	import { appPageHasFooter } from '#lib/components/site/site.js';
	import SiteFrame from '#lib/components/site/site-frame.svelte';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<SiteFrame family="app" footer={appPageHasFooter(page.url.pathname)}>
	{@render children()}
</SiteFrame>
