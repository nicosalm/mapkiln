<!--
	The choices of the tool in hand: the classes an area tool paints, what a stroke of the Area
	or the Realm tool does, or what the Settlement tool puts on the map. A choice that cannot be
	made now stays in reach of the pointer and the keyboard, so that its tooltip can say why and
	what would allow it. An option only has a tooltip when it has a hint or cannot be chosen. Its
	key is already shown beside its label.
-->
<script lang="ts">
	import * as Kbd from '#lib/components/ui/kbd/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { FLOAT_CARD, MAP_TOP_ROW, UNAVAILABLE } from '#lib/styles/surfaces.js';
	import type { Editor } from './editor.svelte';
	import KeyCue from './key-cue.svelte';
	import { AREA_OPTION_KEYS } from './shortcuts';
	import { toolById } from './tools';

	let { editor }: { editor: Editor } = $props();

	const tool = $derived(toolById(editor.tool));
	const options = $derived(editor.toolOptions(tool));
	const selected = $derived(String(options.findIndex((option) => option.chosen)));
</script>

{#if options.length > 0}
	<div class="{FLOAT_CARD} {MAP_TOP_ROW} p-1" data-slot="tool-options">
		<!-- One option is always chosen: pressing the chosen one again leaves it chosen. -->
		<ToggleGroup.Root
			type="single"
			bind:value={
				() => selected,
				(value) => {
					if (value !== '') editor.chooseToolOption(tool, Number(value));
				}
			}
			aria-label={tool.options}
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
								aria-disabled={option.disabledReason ? 'true' : undefined}
								class="relative pr-4! text-sm {UNAVAILABLE}"
							>
								{option.label}
								{#if key}<KeyCue binding={key} />{/if}
							</ToggleGroup.Item>
						{/snippet}
					</Tooltip.Trigger>
					{#if option.disabledReason}
						<Tooltip.Content side="bottom" class="max-w-56">{option.disabledReason}</Tooltip.Content>
					{:else if option.hint}
						<Tooltip.Content side="bottom" class="flex max-w-64 items-center gap-2">
							<span>{option.hint}</span>
							{#if key}<Kbd.Root>{key}</Kbd.Root>{/if}
						</Tooltip.Content>
					{/if}
				</Tooltip.Root>
			{/each}
		</ToggleGroup.Root>
	</div>
{/if}
