<!--
	Writing a named thing's description (PLAN M6), where the bar over its name puts it: @ mentions
	another named thing. It reads out in the cue beside the pointer and in the outline.
-->
<script lang="ts">
	import type { NamedEntity } from '@map/doc';
	import { PANEL } from '../styles/surfaces.js';
	import type { Editor } from './editor.svelte';
	import KeyedText from './keyed-text.svelte';
	import MentionEditor from './mention-editor.svelte';
	import { keyCap } from './shortcuts';

	let { editor, entity }: { editor: Editor; entity: NamedEntity } = $props();

	const HINT = `Type @ to mention a name. ${keyCap('Enter')} keeps it, ${keyCap('Shift')} ${keyCap('Enter')} starts a new line, ${keyCap('Escape')} leaves it.`;
</script>

<div class="{PANEL} w-72 gap-1.5 p-2 text-sm" data-slot="description">
	<MentionEditor
		{editor}
		entityId={entity.id}
		value={entity.description ?? []}
		label={`Description of ${entity.name}`}
		onsave={(written) => editor.describe(entity.id, written)}
		oncancel={() => (editor.describing = undefined)}
	/>
	<p class="text-fg-muted text-xs leading-4"><KeyedText words={HINT} /></p>
</div>
