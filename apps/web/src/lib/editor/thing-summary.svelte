<!--
	What a glance at a named thing tells of it, under its name wherever it is pointed at (the cue on
	the map, a link's preview in Details): its description's first lines, then its first facts, so
	a long description leaves the box no taller. Each part has a rule across the box above it, so
	the box gives it the room of its own margins.
-->
<script lang="ts">
	import type { NamedEntity } from '@map/doc';
	import DescriptionText from './description-text.svelte';
	import { summaryFacts } from './details';
	import type { Editor } from './editor.svelte';
	import FlagMark from './flag-mark.svelte';

	let {
		editor,
		entity,
		wide = false,
	}: {
		editor: Editor;
		entity: NamedEntity;
		/** As wide as its box, at the size of ordinary text, for a card and not a note beside the pointer. */
		wide?: boolean;
	} = $props();

	const PART = $derived(['-mx-2 mt-1 border-t px-2 pt-1', wide ? 'leading-5' : 'max-w-68 leading-4']);

	const facts = $derived(
		summaryFacts(editor.content, editor.customFields, entity, editor.kindOf(entity), editor.entities),
	);
</script>

{#if entity.description}
	<div class={[PART, 'line-clamp-4']} data-slot="summary-description">
		<DescriptionText {editor} parts={entity.description} compact />
	</div>
{/if}
{#if facts.length > 0}
	<dl class={[PART, 'grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-0.5']} data-slot="summary-facts">
		{#each facts as fact (fact.id)}
			<dt class="text-fg-muted">{fact.label}</dt>
			<dd class="flex min-w-0 items-center gap-1.5"><span class="truncate">{fact.value}</span><FlagMark {editor} id={fact.entityId} /></dd>
		{/each}
	</dl>
{/if}
