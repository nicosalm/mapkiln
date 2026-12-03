<!--
	The style the world is drawn in (PLAN D62): Ink, Atlas or Parchment, chosen from a menu in the
	top bar, each shown by its own paper and water in the color scheme on screen. One undo step.
-->
<script lang="ts">
	import PaletteIcon from '@lucide/svelte/icons/palette';
	import { STYLE_PACKS } from '@map/packs';
	import { mode } from 'mode-watcher';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import type { Editor } from './editor.svelte';
	import MenuButton from './menu-button.svelte';

	let { editor }: { editor: Editor } = $props();

	const scheme = $derived(mode.current ?? 'light');
</script>

<MenuButton label="Style" icon={PaletteIcon}>
	<DropdownMenu.RadioGroup value={editor.style.id} onValueChange={(id) => editor.setStyle(id)}>
		{#each STYLE_PACKS as style (style.id)}
			{@const colors = style.palette[scheme]}
			<DropdownMenu.RadioItem value={style.id} closeOnSelect={false}>
				<svg viewBox="0 0 16 12" class="h-3 w-4" aria-hidden="true" data-style-swatch={style.id}>
					<path d="M0.5 7.5 Q4 5.5 8 7.5 T15.5 7.5 V9.5 Q15.5 11.5 13.5 11.5 H2.5 Q0.5 11.5 0.5 9.5 Z" fill={colors[style.terrain.water.shallow]} />
					<path d="M0.5 7.5 Q4 5.5 8 7.5 T15.5 7.5 V2.5 Q15.5 0.5 13.5 0.5 H2.5 Q0.5 0.5 0.5 2.5 Z" fill={colors.paper} />
					<rect x="0.5" y="0.5" width="15" height="11" rx="2" fill="none" class="stroke-border" />
				</svg>
				{style.name}
			</DropdownMenu.RadioItem>
		{/each}
	</DropdownMenu.RadioGroup>
</MenuButton>
