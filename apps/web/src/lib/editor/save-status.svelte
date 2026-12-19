<!--
	Where the world's changes are kept, in a word. A guest's world is saved in this browser. A cloud
	world is Saved once its room has stored every change, reached or not, and saved in this browser
	while changes wait to reach it. Only a slow save is worth announcing, and its dots move while it
	lasts: a change waiting for the room is not being saved.
-->
<script lang="ts">
	import Busy from '../components/busy.svelte';
	import type { Editor } from './editor.svelte';

	let { editor }: { editor: Editor } = $props();

	/** Saves usually land in milliseconds; only a slow one is worth announcing. */
	const SLOW_SAVE_MS = 400;

	let showSaving = $state(false);

	const room = $derived(editor.world.room?.state);
	/** Changes the room has not stored and cannot be sent them yet: they are kept in this browser alone. */
	const waiting = $derived(room ? room.unsaved && room.connection !== 'online' : false);
	const pending = $derived(room ? room.unsaved && !waiting : editor.saveState === 'saving');
	/** What is said, whether it is under way, and where the changes are kept when that is only here. */
	const status = $derived.by((): { text: string; busy?: boolean; where?: string } => {
		if (room && (room.rejection || room.connection === 'refused')) return { text: 'Not saved' };
		if (showSaving) return { text: 'Saving', busy: true };
		return !room || waiting ? { text: 'Saved', where: ' in this browser' } : { text: 'Saved' };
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

<!--
	Someone who may only view has nothing of theirs to save: unless the room refused what they had
	made, nothing is said. The bar's left is the container: where it is narrow the status says less,
	then nothing, so the world's name keeps its room.
-->
{#if !editor.readOnly || room?.rejection}
	<span class="text-fg-muted shrink-0 text-xs whitespace-nowrap @max-xs:hidden" role="status" aria-live="polite" data-save-state={editor.saveState}>
		{#if status.busy}<Busy>{status.text}</Busy>{:else}{status.text}{/if}{#if status.where}<span class="@max-md:hidden">{status.where}</span>{/if}
	</span>
{/if}
