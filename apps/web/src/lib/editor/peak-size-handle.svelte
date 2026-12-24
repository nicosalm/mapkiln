<!--
	The handle on the edge of the selected peak's round (PLAN D102): dragged, or moved by the
	arrow keys while it has the keyboard, it sets how large the peak is made, from half its own
	size to as large as it may grow, one undo step each time it is let go or a key moves it. The
	round shows the size it would be while it is dragged.
-->
<script lang="ts">
	import ClippedText from '../components/clipped-text.svelte';
	import type { Editor } from './editor.svelte';
	import { nextScale } from './sizes';
	import { timesOf } from './times';
	import { screenToWorld } from './view';

	const RESIZE_PEAK = 'Drag to resize the peak';

	let { editor }: { editor: Editor } = $props();

	const PERCENT = 100;
	const KEY_STEPS: Record<string, 1 | -1> = {
		ArrowRight: 1,
		ArrowUp: 1,
		ArrowLeft: -1,
		ArrowDown: -1,
	};

	let handle = $state<HTMLDivElement>();
	let dragging = $state<number>();

	const peak = $derived(editor.barPeak);
	const scale = $derived(editor.peaks.sizeDraft ?? editor.peaks.scale);
	const steps = $derived(editor.peaks.steps);
	const at = $derived(
		peak && editor.screenOf({ x: peak.x + editor.peaks.ownFootM * scale, y: peak.y }),
	);

	/** The share of its own size a pointer's distance from the peak's summit, over the ground, makes it. */
	function scaleAt(event: PointerEvent): number {
		const host = handle?.parentElement;
		if (!peak || !host || editor.peaks.ownFootM <= 0) return scale;
		const rect = host.getBoundingClientRect();
		const local = { x: event.clientX - rect.left, y: event.clientY - rect.top };
		const ground = editor.groundPoint(screenToWorld(local, editor.view, editor.bounds, editor.viewport));
		const share = Math.hypot(ground.x - peak.x, ground.y - peak.y) / editor.peaks.ownFootM;
		return Math.min(steps.most, Math.max(steps.least, share));
	}

	function onpointerdown(event: PointerEvent): void {
		if (!peak) return;
		event.preventDefault();
		handle?.setPointerCapture(event.pointerId);
		dragging = event.pointerId;
		editor.peaks.sizeDraft = editor.peaks.scale;
	}

	function onpointermove(event: PointerEvent): void {
		if (dragging === event.pointerId) editor.peaks.sizeDraft = scaleAt(event);
	}

	function onpointerup(event: PointerEvent): void {
		if (dragging !== event.pointerId) return;
		dragging = undefined;
		editor.peaks.sizeTo(scaleAt(event));
	}

	function cancel(): void {
		dragging = undefined;
		editor.peaks.sizeDraft = undefined;
	}

	function onkeydown(event: KeyboardEvent): void {
		if (!peak) return;
		if (event.key === 'Escape' && dragging !== undefined) {
			event.stopPropagation();
			cancel();
			return;
		}
		const step = KEY_STEPS[event.key];
		const to =
			step !== undefined
				? nextScale(editor.peaks.scale, step, steps)
				: event.key === 'Home'
					? steps.least
					: event.key === 'End'
						? steps.most
						: undefined;
		if (step === undefined && to === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		if (to !== undefined) editor.peaks.sizeTo(to);
	}
</script>

{#if peak && at}
	<ClippedText text={RESIZE_PEAK} always>
		{#snippet element({ reveal })}
	<div
		bind:this={handle}
		{@attach reveal}
		role="slider"
		tabindex="0"
		aria-label="Peak size"
		aria-valuemin={Math.round(steps.least * PERCENT)}
		aria-valuemax={Math.round(steps.most * PERCENT)}
		aria-valuenow={Math.round(scale * PERCENT)}
		aria-valuetext={timesOf(scale)}
		class="border-selection bg-surface-raised focus-visible:outline-focus-ring absolute top-0 left-0 z-10 size-4 cursor-ew-resize touch-none rounded-full border-2 shadow-foot focus-visible:outline-2 focus-visible:outline-offset-2"
		style:transform="translate(calc({at.x}px - 50%), calc({at.y}px - 50%))"
		data-slot="peak-size-handle"
		{onpointerdown}
		{onpointermove}
		{onpointerup}
		onpointercancel={cancel}
		{onkeydown}
	></div>
		{/snippet}
	</ClippedText>
{/if}
