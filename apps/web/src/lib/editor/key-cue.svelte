<!--
	The key that works a button, shown small in its corner: shortcuts are learned by seeing them.
	The button holds it: it must be positioned (`relative`), and names the key for assistive
	technology itself (`aria-keyshortcuts`), since the cue is not part of its name. A key with a
	longer name, such as F2, has no cue: it does not fit in the corner, and its tooltip names it.
-->
<script lang="ts">
	import { keyCue } from './shortcuts';

	let { binding }: { binding: string } = $props();

	const key = $derived(keyCue(binding));
</script>

{#if key?.length === 1}
	<span
		aria-hidden="true"
		data-slot="key-cue"
		class="text-fg-muted text-2xs group-hover/button:text-fg group-hover/toggle:text-fg group-aria-pressed/button:text-fg group-data-[state=on]/toggle:text-fg pointer-events-none absolute right-0.5 bottom-0.5 font-medium select-none"
	>
		{key}
	</span>
{/if}
