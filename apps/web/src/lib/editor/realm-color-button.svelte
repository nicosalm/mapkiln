<!--
	Changes a selected realm's color, from the bar over it: the color its land is edged in and its pieces
	are made in, and its flag's first color, unless the flag was given one of its own.
-->
<script lang="ts">
	import ColorSwatch from '../components/color-swatch.svelte';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { shownScheme } from '../theme/scheme';
	import type { Editor } from './editor.svelte';
	import { realmColors } from './flags';
	import MenuButton from './menu-button.svelte';

	let { editor, realmId }: { editor: Editor; realmId: string } = $props();

	const LABEL = 'Color';

	const realm = $derived(editor.polities.find(({ id }) => id === realmId));
	const colors = $derived(realmColors(editor.sceneStyle, shownScheme()));
</script>

{#if realm}
	<MenuButton label={LABEL} side="top">
		{#snippet face()}<ColorSwatch color={colors.find(({ color }) => color === realm.color)?.hex} />{/snippet}
		<DropdownMenu.RadioGroup aria-label={LABEL} value={String(realm.color)} onValueChange={(value) => editor.colorRealm(realmId, Number(value))}>
			{#each colors as { color, name, hex } (color)}
				<DropdownMenu.RadioItem value={String(color)} closeOnSelect>
					<ColorSwatch color={hex} />
					{name}
				</DropdownMenu.RadioItem>
			{/each}
		</DropdownMenu.RadioGroup>
	</MenuButton>
{/if}
