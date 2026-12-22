<!--
	Puts a bend on a selected route from the bar over it, with no drag (WCAG 2.2, 2.5.7): the bend
	lands on the route's own line and its handle takes the keyboard, so the arrow keys move it.
-->
<script lang="ts">
	import SplineIcon from '@lucide/svelte/icons/spline';
	import { MAX_ROUTE_BENDS } from '@map/doc';
	import type { Editor } from './editor.svelte';
	import ToolButton from './tool-button.svelte';

	let { editor }: { editor: Editor } = $props();

	const FULL = `A route can have up to ${MAX_ROUTE_BENDS} bends.`;
</script>

<ToolButton
	label="Add bend"
	icon={SplineIcon}
	side="top"
	disabledReason={editor.bends.roomForMore ? undefined : FULL}
	onclick={() => editor.bends.add()}
/>
