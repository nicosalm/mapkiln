<!-- Every page of the site but the editor stands in the site's frame. -->
<script lang="ts">
	import SiteFrame from '#lib/components/site/site-frame.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<SiteFrame>
	{@render children()}
</SiteFrame>
