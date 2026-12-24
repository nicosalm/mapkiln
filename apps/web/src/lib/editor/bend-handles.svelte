<!--
	The selected road's bends (PLAN D10): a handle at each point its way must pass. Dragged, or
	moved by the arrow keys while it has the keyboard, a handle moves its bend; a double click or
	Delete takes the bend off, and the road runs as it would without it; each one undo step. A
	click alone changes nothing on the map: it gives the handle the keyboard, which shows filled,
	so Delete then takes that bend off and not the road. A bend being put on the road from its
	line shows here too, following the pointer, until it is let go. A bend put on by the bar's
	button takes the keyboard as soon as its handle is drawn, so the arrow keys move it at once.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import ClippedText from '../components/clipped-text.svelte';
	import { CLICK_SLOP_PX, METERS_PER_MM } from './config';
	import type { Editor } from './editor.svelte';
	import { type Point, screenToWorld } from './view';

	const MOVE_BEND = 'Drag to move this bend. Double-click to remove it.';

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
		'border-selection bg-surface-raised focus:bg-selection focus-visible:outline-focus-ring absolute top-0 left-0 z-10 size-3.5 touch-none rounded-full border-2 shadow-foot focus-visible:outline-2 focus-visible:outline-offset-2';
	const MAP = '[role="application"]';

	/** A press on a handle: its pointer, where it went down, and the bend it holds, taken up once it travels. */
	interface Press {
		pointerId: number;
		index: number;
		from: Point;
		ground: Point;
		bend: Point;
		taken: boolean;
	}

	let press = $state<Press>();
	let handles = $state<(HTMLButtonElement | undefined)[]>([]);
	const dragging = $derived(press?.taken ? press.pointerId : undefined);

	const bends = $derived(editor.canEdit ? editor.bends.bends : []);
	const newIndex = $derived.by(() => {
		const dragged = editor.bends.dragged;
		if (!dragged || dragged.index !== undefined) return undefined;
		return bends.findIndex(({ x, y }) => x === dragged.at.x && y === dragged.at.y);
	});

	$effect(() => {
		const { added } = editor.bends;
		const handle = added === undefined ? undefined : handles[added];
		if (!handle) return;
		handle.focus();
		editor.bends.added = undefined;
	});

	/** The ground under the pointer. */
	function groundAt(event: PointerEvent, host: HTMLElement | null): { x: number; y: number } {
		const rect = (host ?? document.body).getBoundingClientRect();
		const local = { x: event.clientX - rect.left, y: event.clientY - rect.top };
		return editor.groundPoint(screenToWorld(local, editor.view, editor.bounds, editor.viewport));
	}

	function onpointerdown(event: PointerEvent, index: number): void {
		const bend = bends[index];
		if (!bend) return;
		event.preventDefault();
		event.stopPropagation();
		const handle = event.currentTarget as HTMLElement;
		// Keeping the press from the map keeps the keyboard from the handle too: it is given here.
		handle.focus();
		handle.setPointerCapture(event.pointerId);
		press = {
			pointerId: event.pointerId,
			index,
			from: { x: event.clientX, y: event.clientY },
			ground: groundAt(event, handle.parentElement),
			bend,
			taken: false,
		};
	}

	/** Where the bend held would stand with the pointer here: moved as far as the pointer, not to it. */
	function heldAt(event: PointerEvent, held: Press): Point {
		const ground = groundAt(event, (event.currentTarget as HTMLElement).parentElement);
		return { x: held.bend.x + ground.x - held.ground.x, y: held.bend.y + ground.y - held.ground.y };
	}

	function onpointermove(event: PointerEvent): void {
		const held = press;
		if (held?.pointerId !== event.pointerId) return;
		if (!held.taken) {
			if (Math.hypot(event.clientX - held.from.x, event.clientY - held.from.y) <= CLICK_SLOP_PX) return;
			press = { ...held, taken: true };
			editor.bends.start(held.index, held.bend);
		}
		editor.bends.drag(heldAt(event, held));
	}

	function onpointerup(event: PointerEvent): void {
		const held = press;
		if (held?.pointerId !== event.pointerId) return;
		press = undefined;
		if (held.taken) editor.bends.drop(heldAt(event, held));
	}

	function cancel(): void {
		if (press?.taken) editor.bends.cancel();
		press = undefined;
	}

	/**
	 * Takes a bend off from the keyboard, which stays with the bends: with the one now in its
	 * place, or the last of them, and goes back to the map once none is left.
	 */
	async function removeByKey(index: number, handle: HTMLElement): Promise<void> {
		const map = handle.closest<HTMLElement>(MAP);
		editor.bends.remove(index);
		await tick();
		if (handle.isConnected) return;
		const left = map?.querySelectorAll<HTMLElement>('button[data-slot="bend-handle"]');
		(left?.[left.length - 1] ?? map)?.focus();
	}

	/** Takes a bend off by a double click: the keyboard goes back to the map, with no bend picked. */
	function removeByClick(index: number, handle: HTMLElement): void {
		handle.closest<HTMLElement>(MAP)?.focus();
		editor.bends.remove(index);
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
			void removeByKey(index, event.currentTarget as HTMLElement);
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
		<ClippedText text={MOVE_BEND} always>
			{#snippet element({ reveal })}
		<button
			bind:this={handles[index]}
			{@attach reveal}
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
			ondblclick={(event) => removeByClick(index, event.currentTarget)}
			onkeydown={(event) => onkeydown(event, index)}
		></button>
			{/snippet}
		</ClippedText>
	{/if}
{/each}
