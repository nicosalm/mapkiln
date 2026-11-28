<!--
	The typeface the world's names are set in (PLAN D82), chosen as its color is: one of three,
	each shown by an "Aa" drawn from its own face, the world's own pressed. One undo step.
-->
<script lang="ts">
	import type { Face, Typeface } from '@map/text';
	import { TYPEFACES } from '@map/text';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import type { Editor } from './editor.svelte';
	import { face } from './faces';
	import { faceMark } from './typeface-mark';

	let { editor }: { editor: Editor } = $props();

	/** What each typeface is called where it is chosen. */
	const NAMES: Record<Typeface, string> = {
		sans: 'Sans',
		serif: 'Serif',
		hand: 'Hand-lettered',
	};
	/** The letters each typeface is shown by. */
	const SHOWN = 'Aa';

	/** Each typeface's regular face, once read: what its letters are drawn from. */
	let faces = $state<Partial<Record<Typeface, Face>>>({});

	$effect(() => {
		let gone = false;
		for (const typeface of TYPEFACES) {
			face(typeface, 'regular').then(
				(read) => {
					if (!gone) faces = { ...faces, [typeface]: read };
				},
				() => {
					// Until it is read, its button shows the letters in the page's own face.
				},
			);
		}
		return () => {
			gone = true;
		};
	});

	const marks = $derived(
		Object.fromEntries(
			TYPEFACES.map((typeface) => {
				const read = faces[typeface];
				return [typeface, read ? faceMark(read, SHOWN) : undefined];
			}),
		),
	);
</script>

<ToggleGroup.Root
	type="single"
	bind:value={
		() => editor.typeface,
		(value) => {
			const chosen = TYPEFACES.find((typeface) => typeface === value);
			if (chosen) editor.setTypeface(chosen);
		}
	}
	aria-label="Typeface"
>
	{#each TYPEFACES as typeface (typeface)}
		{@const mark = marks[typeface]}
		<Tooltip.Root>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					<ToggleGroup.Item {...props} value={typeface} aria-label={NAMES[typeface]} class="px-2">
						{#if mark}
							<svg viewBox={mark.viewBox} class="h-3.5 w-auto" aria-hidden="true" data-typeface-mark={typeface}>
								<path d={mark.d} fill="currentColor" />
							</svg>
						{:else}
							<span aria-hidden="true">{SHOWN}</span>
						{/if}
					</ToggleGroup.Item>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content side="bottom">{NAMES[typeface]} names</Tooltip.Content>
		</Tooltip.Root>
	{/each}
</ToggleGroup.Root>
