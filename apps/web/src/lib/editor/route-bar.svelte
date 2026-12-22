<!--
	The controls of a selected road that has no name, in a small bar over its middle, as a name has
	its own: name it, change its class, or take it off the map. With Select in hand in Places, where the world is
	edited, while nothing else is under way.
-->
<script lang="ts">
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import { FLOAT_CARD } from '#lib/styles/surfaces.js';
	import { NAME_BAR_GAP_PX } from './config';
	import type { Editor } from './editor.svelte';
	import { capitalized } from './names';
	import RouteBendButton from './route-bend-button.svelte';
	import RouteClassButton from './route-class-button.svelte';
	import ToolButton from './tool-button.svelte';

	let { editor }: { editor: Editor } = $props();

	const HALF = 0.5;
	/** A divider between the bar's controls. */
	const GROUP_GAP = 'mx-0.5 data-vertical:h-5 data-vertical:self-center';

	let width = $state(0);
	let height = $state(0);

	const routeId = $derived(editor.barRoute);
	const noun = $derived(routeId ? (editor.routeListing(routeId)?.noun ?? '') : '');
	/** The road about its middle, as far either way as the bar is wide. */
	const over = $derived(routeId ? editor.routeBarAt(routeId, width * HALF + NAME_BAR_GAP_PX) : undefined);
	/** Kept wholly on the canvas: above the road where it has room, below it where it has not. */
	const left = $derived(
		over
			? Math.min(
					Math.max(over.x - width * HALF, NAME_BAR_GAP_PX),
					editor.viewport.widthPx - width - NAME_BAR_GAP_PX,
				)
			: 0,
	);
	const top = $derived.by(() => {
		if (!over) return 0;
		const above = over.top - NAME_BAR_GAP_PX - height;
		return above >= NAME_BAR_GAP_PX ? above : over.bottom + NAME_BAR_GAP_PX;
	});
</script>

{#if routeId && over}
	<div
		role="toolbar"
		aria-label={capitalized(noun)}
		class="{FLOAT_CARD} absolute top-0 left-0 z-10 flex items-center gap-0.5 p-1"
		style:transform="translate({left}px, {top}px)"
		bind:clientWidth={width}
		bind:clientHeight={height}
		data-slot="route-bar"
	>
		<ToolButton label={`Remove ${noun}`} icon={Trash2Icon} side="top" onclick={() => editor.removeRoute(routeId)} />
		<Separator orientation="vertical" class={GROUP_GAP} />
		<ToolButton label={`Name ${noun}`} icon={PencilIcon} side="top" onclick={() => editor.renameRoute(routeId)} />
		<RouteClassButton {editor} {routeId} />
		<RouteBendButton {editor} />
	</div>
{/if}
