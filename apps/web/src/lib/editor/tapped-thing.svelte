<!--
	What a finger tapped on a map that can only be viewed: its name, what it is, its first facts and
	a way to its Details. A mouse shows the same beside the pointer (`point-cue.svelte`), but a finger
	cannot hover. The card stands at the foot of the map, or at the top where it would cover the tap.
-->
<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '../components/ui/button/index.js';
	import { FLOAT_CARD, MAP_FOOT_ROW, MAP_HEAD_ROW } from '../styles/surfaces.js';
	import { hasDetails } from './details';
	import type { Editor } from './editor.svelte';
	import FlagMark from './flag-mark.svelte';
	import { routeWords } from './route-titles';
	import ThingSummary from './thing-summary.svelte';
	import type { Point } from './view';

	let {
		editor,
		at,
	}: {
		editor: Editor;
		/** Where on the canvas a finger last tapped. Nothing once the mouse is used. */
		at: Point | undefined;
	} = $props();

	/** The tallest card, at the foot of a phone's map, covers this much of it. */
	const FOOT_COVER_PX = 288;

	/** Whether the Details open now were opened from here, over a map with no Outline beside it. */
	let openedHere = $state(false);

	const entity = $derived(editor.entity(editor.selectedId ?? editor.selectedRoute?.entityId));
	const route = $derived(editor.routeListing(editor.selectedRoute?.id));
	const words = $derived.by(() => {
		if (route) return routeWords(route, editor.units);
		return entity && { text: entity.name, note: editor.nounOfEntity(entity) };
	});
	/** The Outline lists what is selected with its own way to Details, so nothing is shown beside it. */
	const shown = $derived(at && !editor.canEdit && !editor.outlineOpen ? words : undefined);
	const written = $derived(entity !== undefined && (hasDetails(entity) || editor.flagOf(entity.id) !== undefined));
	const atHead = $derived.by(() => {
		const { heightPx } = editor.viewport;
		return at !== undefined && at.y > Math.max(heightPx / 2, heightPx - FOOT_COVER_PX);
	});

	function showDetails(id: string): void {
		openedHere = true;
		editor.openDetails(id);
	}

	// Details open the Outline as well. Closing them goes back to the map as it was.
	$effect(() => {
		if (!openedHere || editor.detailsId !== undefined) return;
		openedHere = false;
		editor.outlineOpen = false;
	});
</script>

{#if shown}
	<section aria-label={`About ${shown.text}`} class="{FLOAT_CARD} {atHead ? MAP_HEAD_ROW : MAP_FOOT_ROW} px-2 pt-1 pb-1.5 text-sm" data-slot="tapped-thing">
		<div class="flex items-center gap-1">
			<p class="flex min-w-0 flex-1 items-center gap-1.5">
				<span class="truncate font-medium">{shown.text}</span>
				{#if shown.note}<span class="text-fg-muted shrink-0">{shown.note}</span>{/if}
				<FlagMark {editor} id={entity?.id} />
			</p>
			{#if entity && written}
				<Button variant="outline" onclick={() => showDetails(entity.id)}>Details</Button>
			{/if}
			<Button variant="ghost" size="icon" aria-label="Close" onclick={() => editor.select(undefined)}><XIcon /></Button>
		</div>
		{#if entity}<ThingSummary {editor} {entity} wide />{/if}
	</section>
{/if}
<p class="sr-only" aria-live="polite">{shown ? [shown.text, shown.note].filter(Boolean).join(', ') : ''}</p>
