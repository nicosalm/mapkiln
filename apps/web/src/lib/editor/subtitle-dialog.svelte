<!--
	The line under the world's name on its sheet (PLAN D133), typed here: saved, it is shown on
	the sheet; saved blank, it is taken off. Each save is one undo step.
-->
<script lang="ts">
	import { MAX_SUBTITLE_LENGTH } from '@map/doc';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { Input } from '../components/ui/input/index.js';
	import type { Editor } from './editor.svelte';

	let { editor, open = $bindable(false) }: { editor: Editor; open?: boolean } = $props();

	let text = $state('');

	$effect(() => {
		if (open) text = editor.subtitle;
	});

	function save(event: SubmitEvent): void {
		event.preventDefault();
		editor.setSubtitle(text);
		open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-sm">
		<form onsubmit={save} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>Subtitle</Dialog.Title>
				<Dialog.Description>Shown under the world’s name on the map and in exports.</Dialog.Description>
			</Dialog.Header>
			<Input bind:value={text} aria-label="Subtitle" maxlength={MAX_SUBTITLE_LENGTH} />
			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit">Save</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
