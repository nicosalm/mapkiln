<script lang="ts">
	import type { Editor } from './editor.svelte';

	let { editor }: { editor: Editor } = $props();

	/** Saves usually land in milliseconds; only a slow one is worth announcing. */
	const SLOW_SAVE_MS = 400;

	let showSaving = $state(false);

	$effect(() => {
		if (editor.saveState === 'saved') {
			showSaving = false;
			return;
		}
		const timer = setTimeout(() => {
			showSaving = true;
		}, SLOW_SAVE_MS);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		const guard = (event: BeforeUnloadEvent) => {
			if (editor.saveState === 'saving') event.preventDefault();
		};
		window.addEventListener('beforeunload', guard);
		return () => window.removeEventListener('beforeunload', guard);
	});
</script>

<span
	class="text-fg-muted shrink-0 text-xs whitespace-nowrap"
	role="status"
	aria-live="polite"
	data-save-state={editor.saveState}
>
	{showSaving ? 'Saving…' : 'Saved in this browser'}
</span>
