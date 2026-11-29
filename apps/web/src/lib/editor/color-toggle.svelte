<script lang="ts">
	import PaletteIcon from '@lucide/svelte/icons/palette';
	import { Toggle } from '#lib/components/ui/toggle/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import type { Editor } from './editor.svelte';

	let { editor }: { editor: Editor } = $props();

	const LABEL = 'Color';
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<Toggle {...props} aria-label={LABEL} pressed={editor.colorShown} onPressedChange={() => editor.toggleColor()}>
				<PaletteIcon />
			</Toggle>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content side="bottom">{LABEL}</Tooltip.Content>
</Tooltip.Root>
