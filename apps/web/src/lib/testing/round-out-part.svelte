<!-- Round out for a test: a button that opens it, and its strip. -->
<script lang="ts">
	import type { Editor } from '../editor/editor.svelte';
	import { RoundOut } from '../editor/round-out.svelte';
	import RoundOutBar from '../editor/round-out-bar.svelte';
	import { ROUND_OUT_LABEL } from '../editor/round-out-words';

	let { editor }: { editor: Editor } = $props();

	// svelte-ignore state_referenced_locally
	const roundOut = new RoundOut(editor);
</script>

<button type="button" aria-pressed={roundOut.open} onclick={() => roundOut.toggle()}>{ROUND_OUT_LABEL}</button>
<RoundOutBar {editor} {roundOut} />
