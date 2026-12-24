<!-- One of a row of pictures to choose from, such as a flag's layouts: a tile named beside the pointer. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import ClippedText from '../components/clipped-text.svelte';
	import * as ToggleGroup from '../components/ui/toggle-group/index.js';

	let { value, label, children }: { value: string; label: string; children: Snippet } = $props();
</script>

<ClippedText text={label} always>
	{#snippet element({ reveal })}
		<ToggleGroup.Item {@attach reveal} {value} class="h-auto w-full min-w-0 p-1.5!" aria-label={label}>
			<span class="border-border-strong w-full overflow-hidden rounded-xs border">{@render children()}</span>
		</ToggleGroup.Item>
	{/snippet}
</ClippedText>
