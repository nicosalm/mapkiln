<!--
	Where the world's changes are kept, in a word. A guest's world is saved in this browser. A cloud
	world is Saved once its room has stored every change, and saved in this browser while it cannot
	reach the room. Only a slow save is worth announcing.
-->
<script lang="ts">
	import type { Editor } from './editor.svelte';

	let { editor }: { editor: Editor } = $props();

	/** Saves usually land in milliseconds; only a slow one is worth announcing. */
	const SLOW_SAVE_MS = 400;

	let showSaving = $state(false);

	const room = $derived(editor.world.room?.state);
	const pending = $derived(room ? room.unsaved : editor.saveState === 'saving');
	const text = $derived.by(() => {
		if (room && (room.rejection || room.connection === 'refused')) return 'Not saved';
		if (showSaving) return 'Saving…';
		return room?.connection === 'online' ? 'Saved' : 'Saved in this browser';
	});

	$effect(() => {
		if (!pending) {
			showSaving = false;
			return;
		}
		const timer = setTimeout(() => {
			showSaving = true;
		}, SLOW_SAVE_MS);
		return () => clearTimeout(timer);
	});

	// Leaving is safe once a change is in this browser: a cloud world sends the rest on its next visit.
	$effect(() => {
		const guard = (event: BeforeUnloadEvent) => {
			if (editor.saveState === 'saving') event.preventDefault();
		};
		window.addEventListener('beforeunload', guard);
		return () => window.removeEventListener('beforeunload', guard);
	});
</script>

<!-- Someone who may only view has nothing of theirs to save: unless the room refused what they had made, nothing is said. -->
{#if !editor.readOnly || room?.rejection}
	<span class="text-fg-muted shrink-0 text-xs whitespace-nowrap" role="status" aria-live="polite" data-save-state={editor.saveState}>
		{text}
	</span>
{/if}
