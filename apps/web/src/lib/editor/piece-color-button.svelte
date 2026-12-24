<!--
	Changes a selected piece's color, from the bar over it. A piece is the color of the realm it belongs
	to, so to choose a realm's is to have it join that realm; white and black are for one of no realm.
	The button is a swatch of the color it has.
-->
<script lang="ts">
	import { DEFAULT_PIECE_TONE, PIECE_TONES, type PieceTone } from '@map/engine';
	import ColorSwatch from '../components/color-swatch.svelte';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { shownScheme } from '../theme/scheme';
	import type { Editor } from './editor.svelte';
	import { flagColorHex } from './flags';
	import MenuButton from './menu-button.svelte';
	import { groupLabel } from './names';
	import { byText } from './text-order';

	let { editor, pieceId }: { editor: Editor; pieceId: string } = $props();

	const LABEL = 'Color';
	const TONE_NAMES: Record<PieceTone, string> = { light: 'White', dark: 'Black' };

	const piece = $derived(editor.pieceRecords.find(({ id }) => id === pieceId));
	const realm = $derived(editor.allegianceOf(pieceId));
	const tones = $derived.by(() => {
		const colors = editor.sceneStyle.palette[shownScheme()];
		const hex = { light: colors['piece-light'], dark: colors['piece-dark'] };
		return PIECE_TONES.map((tone) => ({ id: tone, name: TONE_NAMES[tone], hex: hex[tone] }));
	});
	const realms = $derived(
		editor.polities
			.map(({ id, color }) => ({
				id,
				name: editor.entity(id)?.name ?? '',
				hex: flagColorHex(color, editor.sceneStyle, shownScheme()),
			}))
			.toSorted((a, b) => byText(a.name, b.name)),
	);
	const chosen = $derived(realm?.id ?? piece?.tone ?? DEFAULT_PIECE_TONE);
	const hex = $derived([...realms, ...tones].find(({ id }) => id === chosen)?.hex);

	function choose(value: string): void {
		const tone = PIECE_TONES.find((each) => each === value);
		editor.colorPiece(pieceId, tone ? { tone } : { realm: value });
	}
</script>

{#snippet choices(offered: readonly { id: string; name: string; hex: string }[])}
	{#each offered as each (each.id)}
		<DropdownMenu.RadioItem value={each.id} closeOnSelect>
			<ColorSwatch color={each.hex} />
			{each.name}
		</DropdownMenu.RadioItem>
	{/each}
{/snippet}

{#if piece}
	<MenuButton label={LABEL} side="top">
		{#snippet face()}<ColorSwatch color={hex} />{/snippet}
		<DropdownMenu.RadioGroup aria-label={LABEL} value={chosen} onValueChange={choose}>
			{#if realms.length > 0}
				<DropdownMenu.Label>{groupLabel('polity', editor.content)}</DropdownMenu.Label>
				{@render choices(realms)}
				<DropdownMenu.Separator />
			{/if}
			{@render choices(tones)}
		</DropdownMenu.RadioGroup>
	</MenuButton>
{/if}
