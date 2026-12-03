<!--
	The selected road's bends (PLAN D10): a handle at each point its way must pass. Dragged, or
	moved by the arrow keys while it has the keyboard, a handle moves its bend; Delete takes the
	bend off; each one undo step. A bend being put on the road from its line shows here too,
	following the pointer, until it is let go.
-->
<script lang="ts">
	import { METERS_PER_MM } from './config';
	import type { Editor } from './editor.svelte';
	import { screenToWorld } from './view';

	let { editor }: { editor: Editor } = $props();

	/** An arrow key moves a bend this far on paper; with Shift, this many times as far. */
	const KEY_STEP_MM = 0.5;
	const KEY_LEAP = 10;
	const KEY_MOVES: Record<string, readonly [number, number]> = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1],
	};
	const REMOVE_KEYS = new Set(['Delete', 'Backspace']);
	const HANDLE =
		'border-selection bg-surface-raised focus-visible:outline-focus-ring absolute top-0 left-0 z-10 size-3.5 touch-none rounded-full border-2 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2';

	let dragging = $state<number>();

	const bends = $derived(editor.canEdit ? editor.bends.bends : []);
	const newIndex = $derived.by(() => {
		const dragged = editor.bends.dragged;
		if (!dragged || dragged.index !== undefined) return undefined;
		return bends.findIndex(({ x, y }) => x === dragged.at.x && y === dragged.at.y);
	});

	/** The ground under the pointer. */
	function groundAt(event: PointerEvent, host: HTMLElement | null): { x: number; y: number } {
		const rect = (host ?? document.body).getBoundingClientRect();
		const local = { x: event.clientX - rect.left, y: event.clientY - rect.top };
		return editor.groundPoint(screenToWorld(local, editor.view, editor.bounds, editor.viewport));
	}

	function onpointerdown(event: PointerEvent, index: number): void {
		event.preventDefault();
		event.stopPropagation();
		const handle = event.currentTarget as HTMLElement;
		handle.setPointerCapture(event.pointerId);
		dragging = event.pointerId;
		editor.bends.start(index, groundAt(event, handle.parentElement));
	}

	function onpointermove(event: PointerEvent): void {
		if (dragging !== event.pointerId) return;
		editor.bends.drag(groundAt(event, (event.currentTarget as HTMLElement).parentElement));
	}

	function onpointerup(event: PointerEvent): void {
		if (dragging !== event.pointerId) return;
		dragging = undefined;
		editor.bends.drop(groundAt(event, (event.currentTarget as HTMLElement).parentElement));
	}

	function cancel(): void {
		dragging = undefined;
		editor.bends.cancel();
	}

	function onkeydown(event: KeyboardEvent, index: number): void {
		if (event.key === 'Escape' && dragging !== undefined) {
			event.stopPropagation();
			cancel();
			return;
		}
		if (REMOVE_KEYS.has(event.key)) {
			event.preventDefault();
			event.stopPropagation();
			editor.bends.remove(index);
			return;
		}
		const move = KEY_MOVES[event.key];
		const bend = bends[index];
		if (!move || !bend) return;
		event.preventDefault();
		event.stopPropagation();
		const stepM = KEY_STEP_MM * METERS_PER_MM * (event.shiftKey ? KEY_LEAP : 1);
		editor.bends.move(index, { x: bend.x + move[0] * stepM, y: bend.y + move[1] * stepM });
	}
</script>

{#each bends as bend, index (index)}
	{@const at = editor.screenOf(bend)}
	{#if index === newIndex}
		<div class="{HANDLE} pointer-events-none" style:transform="translate(calc({at.x}px - 50%), calc({at.y}px - 50%))" data-slot="bend-handle"></div>
	{:else}
		<button
			type="button"
			aria-label="Bend {index + 1} of {bends.length}"
			aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Delete"
			class="{HANDLE} {dragging === undefined ? 'cursor-grab' : 'cursor-grabbing'}"
			style:transform="translate(calc({at.x}px - 50%), calc({at.y}px - 50%))"
			data-slot="bend-handle"
			onpointerdown={(event) => onpointerdown(event, index)}
			{onpointermove}
			{onpointerup}
			onpointercancel={cancel}
			onkeydown={(event) => onkeydown(event, index)}
		></button>
	{/if}
{/each}
