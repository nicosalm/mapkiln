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

	let { editor, entity }: { editor: Editor; entity: NamedEntity } = $props();

	const facts = $derived(
		summaryFacts(editor.content, editor.customFields, entity, editor.kindOf(entity), editor.entities),
	);
</script>

{#if entity.description}
	<div class="-mx-2 mt-1 line-clamp-4 max-w-68 border-t px-2 pt-1 leading-4" data-slot="summary-description">
		<DescriptionText {editor} parts={entity.description} compact />
	</div>
{/if}
{#if facts.length > 0}
	<dl class="-mx-2 mt-1 grid max-w-68 grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-0.5 border-t px-2 pt-1 leading-4" data-slot="summary-facts">
		{#each facts as fact (fact.id)}
			<dt class="text-fg-muted">{fact.label}</dt>
			<dd class="flex min-w-0 items-center gap-1.5"><span class="truncate">{fact.value}</span><FlagMark {editor} id={fact.entityId} /></dd>
		{/each}
	</dl>
{/if}
