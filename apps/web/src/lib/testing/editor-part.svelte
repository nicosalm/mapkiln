<!--
	A part of the editor drawn on its own in a test, inside what the root layout puts around
	every page.
-->
<script lang="ts">
	import type { Component } from 'svelte';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import type { Editor } from '../editor/editor.svelte';

	let { component: Part, editor }: { component: Component<{ editor: Editor }>; editor: Editor } = $props();
</script>

<Tooltip.Provider>
	<main>
		<Part {editor} />
	</main>
</Tooltip.Provider>
