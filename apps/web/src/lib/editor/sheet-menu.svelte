<!--
	What is shown on the sheet a print is laid on (PLAN M6): the frame, the title, the north
	arrow and the scale bar, each turned on or off from a menu in the top bar, one undo step each.
	They are drawn on the map as they will be printed, and in every export.
-->
<script lang="ts">
	import FrameIcon from '@lucide/svelte/icons/frame';
	import { SHEET_PARTS, type SheetPart } from '@map/engine';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import type { Editor } from './editor.svelte';
	import MenuButton from './menu-button.svelte';

	let { editor }: { editor: Editor } = $props();

	const PART_LABELS: Record<SheetPart, string> = {
		frame: 'Frame',
		title: 'Title',
		north: 'North arrow',
		scale: 'Scale bar',
	};

	function toggle(part: SheetPart, shown: boolean): void {
		const now = new Set(editor.sheet);
		if (shown) now.add(part);
		else now.delete(part);
		editor.setSheet([...now]);
	}
</script>

<MenuButton label="Decorations" icon={FrameIcon} marked={editor.sheet.length > 0}>
	{#each SHEET_PARTS as part (part)}
		<DropdownMenu.CheckboxItem
			checked={editor.sheet.includes(part)}
			closeOnSelect={false}
			onCheckedChange={(shown) => toggle(part, shown)}
		>
			{PART_LABELS[part]}
		</DropdownMenu.CheckboxItem>
	{/each}
</MenuButton>
