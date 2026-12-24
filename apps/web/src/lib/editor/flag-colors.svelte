<!--
	A flag's colors (PLAN D160): the part to change, the colors it is offered, and any other by its code
	or from the picker. The first row holds the realm colors, white and black. Chosen for the flag's first
	color, a realm color is given to the realm with it, so its land and its flag match; every other color
	is the flag's alone.
-->
<script lang="ts" module>
	/** What of a flag has a color of its own. */
	export type Part = 'first' | 'second' | 'third' | 'symbol';
</script>

<script lang="ts">
	import CheckIcon from '@lucide/svelte/icons/check';
	import PipetteIcon from '@lucide/svelte/icons/pipette';
	import type { FlagColor } from '@map/doc';
	import type { StylePack } from '@map/packs';
	import ClippedText from '../components/clipped-text.svelte';
	import ColorPicker from '../components/color-picker.svelte';
	import ColorSwatch from '../components/color-swatch.svelte';
	import { Input } from '../components/ui/input/index.js';
	import { Toggle } from '../components/ui/toggle/index.js';
	import * as ToggleGroup from '../components/ui/toggle-group/index.js';
	import { hexCode, isWholeCode } from '../theme/hsv';
	import { shownScheme } from '../theme/scheme';
	import { flagColorHex, inkOn, type OfferedColor } from './flags';

	let {
		parts,
		offered,
		style,
		labelledby,
		onpaint,
	}: {
		/** The colors this flag shows, each to be taken up and changed. */
		parts: readonly { part: Part; color: FlagColor }[];
		offered: readonly OfferedColor[];
		style: StylePack;
		labelledby: string;
		onpaint: (part: Part, color: FlagColor) => void;
	} = $props();

	const id = $props.id();
	const PART_NAMES: Record<Part, string> = { first: 'First', second: 'Second', third: 'Third', symbol: 'Symbol' };

	const hexOf = (color: FlagColor) => flagColorHex(color, style, shownScheme());

	let taken = $state<Part>('first');
	const current = $derived(parts.find(({ part }) => part === taken) ?? parts[0]);
	const hex = $derived(current ? hexOf(current.color) : '');
	/** Told by what is kept: a realm color's code, typed, is the flag's alone and does not go with the realm. */
	const chosen = $derived(offered.find((each) => each.color === current?.color));

	let picking = $state(false);
	/** The code as it is typed, while it is. Of six digits it is taken at once; one of three may be half of a longer one, so it is taken as the field is left. */
	let typed = $state<string>();

	function paint(color: FlagColor): void {
		if (current) onpaint(current.part, color);
	}

	function paintCode(words: string): void {
		const code = hexCode(words);
		if (!code || code === hex) return;
		paint(offered.find((each) => each.hex === code && typeof each.color !== 'number')?.color ?? code);
	}

	function leaveCode(): void {
		if (typed !== undefined) paintCode(typed);
		typed = undefined;
	}
</script>

{#if current}
	{@const name = PART_NAMES[current.part]}
	<ToggleGroup.Root
		type="single"
		size="sm"
		aria-labelledby={labelledby}
		class="flex-wrap justify-start"
		bind:value={
			() => current.part,
			(value) => {
				taken = parts.find(({ part }) => part === value)?.part ?? taken;
				typed = undefined;
			}
		}
	>
		{#each parts as { part, color } (part)}
			<ToggleGroup.Item value={part} class="gap-1.5 px-2! text-sm"><ColorSwatch color={hexOf(color)} />{PART_NAMES[part]}</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
	<ToggleGroup.Root
		type="single"
		variant="outline"
		spacing={1.5}
		aria-label={`${name} color`}
		class="grid w-full grid-cols-10"
		bind:value={
			() => chosen?.name ?? '',
			(value) => {
				const color = offered.find((each) => each.name === value)?.color;
				typed = undefined;
				if (color !== undefined) paint(color);
			}
		}
	>
		{#each offered as each (each.name)}
			<ClippedText text={each.name} always>
				{#snippet element({ reveal })}
					<ToggleGroup.Item
						{@attach reveal}
						value={each.name}
						aria-label={each.name}
						class="bg-swatch hover:bg-swatch held:bg-swatch held:hover:bg-swatch inset-shadow-swatch held:inset-shadow-swatch h-8 w-full min-w-0 rounded-md border-0 p-0"
						style="--swatch: {each.hex}"
					>
						{#if each === chosen}<CheckIcon strokeWidth={3} color={inkOn(each.hex)} />{/if}
					</ToggleGroup.Item>
				{/snippet}
			</ClippedText>
		{/each}
	</ToggleGroup.Root>
	<div class="flex items-center gap-2">
		<label for="{id}-hex" class="text-sm">Hex</label>
		<Input
			id="{id}-hex"
			class="w-28 font-mono"
			autocomplete="off"
			spellcheck="false"
			bind:value={
				() => typed ?? hex.toUpperCase(),
				(words) => {
					typed = words;
					if (isWholeCode(words)) paintCode(words);
				}
			}
			onfocus={(event) => event.currentTarget.select()}
			onblur={leaveCode}
			onkeydown={(event) => {
				if (event.key === 'Enter') leaveCode();
			}}
		/>
		<Toggle variant="outline" class="ml-auto" bind:pressed={picking}><PipetteIcon />Color picker</Toggle>
	</div>
	{#if picking}
		<ColorPicker label={`${name} color picker`} value={hex} onchange={paintCode} />
	{/if}
{/if}
