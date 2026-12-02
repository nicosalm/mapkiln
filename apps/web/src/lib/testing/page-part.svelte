<!--
	A part of a page drawn on its own in a test, inside what the root layout puts around every
	page.
-->
<script lang="ts">
	import type { Component } from 'svelte';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';

	// biome-ignore lint/suspicious/noExplicitAny: any part of a page, whatever props it takes, with or without any.
	type AnyComponent = Component<any>;
	let { component: Part, props = {} }: { component: AnyComponent; props?: Record<string, unknown> } = $props();
</script>

<Tooltip.Provider>
	<Part {...props} />
</Tooltip.Provider>
