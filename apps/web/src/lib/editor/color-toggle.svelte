<script lang="ts">
	import PaletteIcon from '@lucide/svelte/icons/palette';
	import { Button } from '#lib/components/ui/button/index.js';
	import type { Editor } from './editor.svelte';

	let { editor }: { editor: Editor } = $props();
</script>

<Button
	variant="ghost"
	size="sm"
	aria-pressed={editor.colorShown}
	class={editor.colorShown ? 'bg-surface-hover' : undefined}
	onclick={() => editor.toggleColor()}
>
	<PaletteIcon />
	Color
</Button>
