<script lang="ts">
	import * as Kbd from '#lib/components/ui/kbd/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import type { Editor } from './editor.svelte';
	import KeyCue from './key-cue.svelte';
	import { AREA_OPTION_KEYS } from './shortcuts';
	import { toolById } from './tools';

	let { editor }: { editor: Editor } = $props();

	const tool = $derived(toolById(editor.tool));
	const layer = $derived(tool.paints && tool.paints.layer !== 'surface' ? tool.paints.layer : undefined);
	const options = $derived(layer ? editor.areaOptions(layer) : []);
	const selected = $derived(
		layer ? String(options.findIndex((option) => option.value === editor.areaClass[layer])) : '',
	);
</script>

{#if layer}
	<div class="bg-surface-raised absolute top-3 left-1/2 -translate-x-1/2 rounded-lg border p-1 shadow-md">
		<!-- One option is always chosen: pressing the chosen one again leaves it chosen. -->
		<ToggleGroup.Root
			type="single"
			bind:value={
				() => selected,
				(value) => {
					if (value !== '') editor.chooseAreaOption(layer, Number(value));
				}
			}
			aria-label={`${tool.label} to paint`}
		>
			{#each options as option, index (option.label)}
				{@const key = AREA_OPTION_KEYS[index]}
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<ToggleGroup.Item
								{...props}
								value={String(index)}
								aria-keyshortcuts={key}
								class="relative pr-4! text-sm"
							>
								{option.label}
								{#if key}<KeyCue binding={key} />{/if}
							</ToggleGroup.Item>
						{/snippet}
					</Tooltip.Trigger>
					{#if key}
						<Tooltip.Content side="bottom"><Kbd.Root>{key}</Kbd.Root></Tooltip.Content>
					{/if}
				</Tooltip.Root>
			{/each}
		</ToggleGroup.Root>
	</div>
{/if}
