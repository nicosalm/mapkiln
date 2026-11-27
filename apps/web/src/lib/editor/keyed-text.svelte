<!--
	A sentence that names keys (`keyCap`): each key is shown as a cap, called what the keyboard
	in use calls it. A cap is as tall as a line of the small text it sits in, so the line that
	holds one stands no farther from its neighbors than any other.
-->
<script lang="ts">
	import * as Kbd from '#lib/components/ui/kbd/index.js';
	import { keyedParts, keyName } from './shortcuts';

	let { words }: { words: string } = $props();

	const parts = $derived(keyedParts(words));
</script>

{#each parts as part, index (index)}{#if 'key' in part}<Kbd.Root class="h-4 min-w-4">{keyName(part.key)}</Kbd.Root>{:else}{part.text}{/if}{/each}
