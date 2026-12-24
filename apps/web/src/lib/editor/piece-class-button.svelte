<!--
	Changes what a selected piece is, from the bar over it: an army into a fleet. Where a road's
	button changes it at once, there being two kinds, this opens the pack's kinds, each shown as the
	piece it would be.
-->
<script lang="ts">
	import ArrowLeftRightIcon from '@lucide/svelte/icons/arrow-left-right';
	import { pieceDrawnAs } from '@map/engine';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { METERS_PER_MM } from './config';
	import type { Editor } from './editor.svelte';
	import MenuButton from './menu-button.svelte';
	import { USUAL_LIGHT } from './piece-art';
	import PiecePicture from './piece-picture.svelte';
	import { SHORTCUTS } from './shortcuts';

	let { editor, pieceId }: { editor: Editor; pieceId: string } = $props();

	const LABEL = 'Change type';
	const PICTURE_PX = 40;

	const piece = $derived(editor.pieceRecords.find(({ id }) => id === pieceId));
	const choices = $derived.by(() => {
		if (!piece) return [];
		const { classes } = editor.content.pieces;
		const color = editor.allegianceOf(pieceId)?.color;
		return classes.map(({ id, label }) => ({
			id,
			label,
			drawn: pieceDrawnAs(
				{ classId: id, tone: piece.tone, ...(color === undefined ? {} : { color }) },
				{ classes, style: editor.sceneStyle, look: editor.pieceLook, metersPerMm: METERS_PER_MM },
			),
		}));
	});

	// A bar that goes while its menu is open does not leave the next one's open.
	$effect(() => () => {
		editor.pieces.choosingClass = false;
	});
</script>

{#if piece}
	<MenuButton label={LABEL} icon={ArrowLeftRightIcon} binding={SHORTCUTS.barType} side="top" bind:open={editor.pieces.choosingClass}>
		<DropdownMenu.RadioGroup aria-label={LABEL} value={piece.classId} onValueChange={(classId) => editor.changePieceClass(pieceId, classId)}>
			{#each choices as { id, label, drawn } (id)}
				<DropdownMenu.RadioItem value={id} closeOnSelect>
					{#if drawn}
						<PiecePicture piece={drawn} style={editor.sceneStyle} light={editor.scene?.terrain.light ?? USUAL_LIGHT} sidePx={PICTURE_PX} shadowless class="-mt-3 -mr-2 -mb-1.5 -ml-1.5" />
					{/if}
					{label}
				</DropdownMenu.RadioItem>
			{/each}
		</DropdownMenu.RadioGroup>
	</MenuButton>
{/if}
