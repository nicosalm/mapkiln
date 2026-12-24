<!--
	The handle on the edge of the selected sea's reach (PLAN D85): dragged, or moved by the arrow
	keys while it has the keyboard, it sets how far the sea's name reaches over open water, one
	undo step each time it is let go or a key moves it. The round it would reach over is outlined
	while it is dragged.
-->
<script lang="ts">
	import { heldSeaReachM } from '@map/engine';
	import ClippedText from '../components/clipped-text.svelte';
	import { METERS_PER_MM } from './config';
	import type { Editor } from './editor.svelte';
	import { formatDistance } from './scale';
	import { screenToWorld } from './view';

	const CHANGE_REACH = 'Drag to change how far the name reaches';

	let { editor }: { editor: Editor } = $props();

	/** An arrow key moves the reach this far on paper; with Shift, this many times as far. */
	const KEY_STEP_MM = 2;
	const KEY_LEAP = 10;
	const LEAST_M = heldSeaReachM(0, METERS_PER_MM);
	const MOST_M = heldSeaReachM(Number.MAX_VALUE, METERS_PER_MM);
	const KEY_STEPS: Record<string, number> = {
		ArrowRight: 1,
		ArrowUp: 1,
		ArrowLeft: -1,
		ArrowDown: -1,
	};

	let handle = $state<HTMLDivElement>();
	let dragging = $state<number>();

	const reach = $derived(editor.barName ? editor.selectedReach : undefined);
	const at = $derived(reach && editor.screenOf({ x: reach.x + reach.radiusM, y: reach.y }));
	const reachMm = $derived(reach ? Math.round(reach.radiusM / METERS_PER_MM) : 0);

	/** How far from the middle of the sea's reach a pointer is, on the ground. */
	function reachAt(event: PointerEvent): number {
		const host = handle?.parentElement;
		if (!reach || !host) return 0;
		const rect = host.getBoundingClientRect();
		const local = { x: event.clientX - rect.left, y: event.clientY - rect.top };
		const page = screenToWorld(local, editor.view, editor.bounds, editor.viewport);
		return Math.hypot(page.x - reach.x, page.y - reach.y);
	}

	function onpointerdown(event: PointerEvent): void {
		if (!reach) return;
		event.preventDefault();
		handle?.setPointerCapture(event.pointerId);
		dragging = event.pointerId;
		editor.reachDraft = reach.radiusM;
	}

	function onpointermove(event: PointerEvent): void {
		if (dragging === event.pointerId) editor.reachDraft = reachAt(event);
	}

	function onpointerup(event: PointerEvent): void {
		if (dragging !== event.pointerId) return;
		dragging = undefined;
		editor.setReach(reachAt(event));
	}

	function cancel(): void {
		dragging = undefined;
		editor.reachDraft = undefined;
	}

	function onkeydown(event: KeyboardEvent): void {
		if (!reach) return;
		const step = KEY_STEPS[event.key];
		const to =
			step !== undefined
				? reach.radiusM + step * KEY_STEP_MM * METERS_PER_MM * (event.shiftKey ? KEY_LEAP : 1)
				: event.key === 'Home'
					? LEAST_M
					: event.key === 'End'
						? MOST_M
						: undefined;
		if (event.key === 'Escape' && dragging !== undefined) {
			event.stopPropagation();
			cancel();
			return;
		}
		if (to === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		editor.setReach(to);
	}
</script>

{#if reach && at}
	<ClippedText text={CHANGE_REACH} always>
		{#snippet element({ reveal })}
	<div
		bind:this={handle}
		{@attach reveal}
		role="slider"
		tabindex="0"
		aria-label="How far the name reaches"
		aria-valuemin={Math.round(LEAST_M / METERS_PER_MM)}
		aria-valuemax={Math.round(MOST_M / METERS_PER_MM)}
		aria-valuenow={reachMm}
		aria-valuetext={formatDistance(reach.radiusM, editor.units)}
		class="border-selection bg-surface-raised focus-visible:outline-focus-ring absolute top-0 left-0 z-10 size-4 cursor-ew-resize touch-none rounded-full border-2 shadow-foot focus-visible:outline-2 focus-visible:outline-offset-2"
		style:transform="translate(calc({at.x}px - 50%), calc({at.y}px - 50%))"
		data-slot="reach-handle"
		{onpointerdown}
		{onpointermove}
		{onpointerup}
		onpointercancel={cancel}
		{onkeydown}
	></div>
		{/snippet}
	</ClippedText>
{/if}
