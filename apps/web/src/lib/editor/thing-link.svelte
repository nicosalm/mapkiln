<!--
	A link to a named thing's Details. Pointed at, or with the keyboard on it, it previews the thing
	as the cue on the map tells of it: its name and kind, then the start of its description and its
	first facts. Every link to a thing in Details is one: a mention, a field naming a thing, a row of
	what names it.
-->
<script lang="ts">
	import type { NamedEntity } from '@map/doc';
	import ClippedText from '../components/clipped-text.svelte';
	import type { Editor } from './editor.svelte';
	import ThingSummary from './thing-summary.svelte';

	let {
		editor,
		thing,
		onfollow,
		class: className,
	}: {
		editor: Editor;
		thing: NamedEntity;
		/** Follows the link, given the thing's id. */
		onfollow: (id: string) => void;
		class: string;
	} = $props();
</script>

{#snippet preview()}
	<div class="whitespace-nowrap">{thing.name}<span class="text-fg-muted">, {editor.nounOfEntity(thing)}</span></div>
	<ThingSummary {editor} entity={thing} />
{/snippet}

<!-- One line: a space between tags would show beside the inline text round a mention. -->
<ClippedText text={thing.name} always body={preview}>{#snippet element({ reveal })}<button {@attach reveal} type="button" class={className} onclick={() => onfollow(thing.id)}>{thing.name}</button>{/snippet}</ClippedText>
