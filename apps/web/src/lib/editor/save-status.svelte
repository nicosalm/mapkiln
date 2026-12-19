<!--
	Where the world's changes are kept, in a word, said where it needs saying, as autosaving editors
	do (`save-words.ts` says which). A cloud world online with its room shows nothing: Saved is
	read aloud and not drawn. Away from it with no change waiting, nothing is said either, since
	what the room holds is not known until it is online again. A guest's world is saved in this
	browser, and so is a cloud world's while changes wait to reach its room, which is said in full,
	since they are nowhere else. Only a slow save is worth announcing, its dot pulsing while it
	lasts: a change waiting for the room is not being saved.
-->
<script lang="ts">
	import Busy from '../components/busy.svelte';
	import type { Editor } from './editor.svelte';
	import { KEPT_HERE, SAVED_WORDS, savedWhere } from './save-words';

	let { editor }: { editor: Editor } = $props();

	/** Saves usually land in milliseconds; only a slow one is worth announcing. */
	const SLOW_SAVE_MS = 400;

	let showSaving = $state(false);

	const room = $derived(editor.world.room?.state);
	const where = $derived(savedWhere(room, editor.saveState !== 'failed'));
	/** Changes the room has not stored but can be sent now: a save under way. */
	const pending = $derived(room ? room.unsaved && room.connection === 'online' : editor.saveState === 'saving');
	/** What is said, whether it is under way, and where the changes are kept when that is only here. */
	const status = $derived.by((): { text: string; busy?: boolean; where?: string; whole?: boolean; quiet?: boolean } => {
		if (where === 'refused') return { text: SAVED_WORDS.refused };
		if (showSaving) return { text: 'Saving', busy: true };
		if (where === 'reaching') return { text: '' };
		if (where === 'saved') return { text: SAVED_WORDS.saved, quiet: true };
		// Where they are kept is said only where the bar has room for it. A cloud world's changes kept
		// here alone are not saved as its others are, so they are said in full or not at all.
		return { text: SAVED_WORDS.saved, where: KEPT_HERE, whole: room !== undefined };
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
	// Changes kept nowhere are asked about.
	$effect(() => {
		const guard = (event: BeforeUnloadEvent) => {
			if (editor.saveState === 'saving' || where === 'refused') event.preventDefault();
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
		{#if status.busy}<Busy>{status.text}</Busy>{:else if status.quiet}<span class="sr-only">{status.text}</span>{:else if status.whole}<span class="@max-md:hidden">{status.text}{status.where}</span>{:else}{status.text}{#if status.where}<span class="@max-md:hidden">{status.where}</span>{/if}{/if}
	</span>
{/if}
