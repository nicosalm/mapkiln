<!-- Asks before the unsaved edits in a Details page are let go: closing it, or going to another thing's, waits on the answer. -->
<script lang="ts">
	import * as AlertDialog from '../components/ui/alert-dialog/index.js';
	import { Button } from '../components/ui/button/index.js';
	import type { Editor } from './editor.svelte';

	let {
		editor,
		name,
		ondiscard,
	}: {
		editor: Editor;
		/** What the edits are to. */
		name: string;
		/** Lets go of what was typed, before the change that waited is made. */
		ondiscard: () => void;
	} = $props();
</script>

<AlertDialog.Root
	open={editor.detailsAsked !== undefined}
	onOpenChange={(open) => {
		if (!open) editor.keepDetails();
	}}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>Discard unsaved changes?</AlertDialog.Title>
			<AlertDialog.Description>Your changes to {name} have not been saved.</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>Keep editing</AlertDialog.Cancel>
			<Button
				variant="destructive"
				onclick={() => {
					ondiscard();
					editor.discardDetails();
				}}>Discard</Button
			>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
