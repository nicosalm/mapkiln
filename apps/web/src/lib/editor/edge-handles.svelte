<!--
	The grips on the world's edges (PLAN D133), in the Terrain stage for whoever may edit: one on
	each side, dragged to resize the world, or moved a step by the arrow keys while a
	side's grip has the keyboard. While one moves, the world it would make is outlined, what lies
	past it is dimmed, and a readout gives its size and what it would cut off; Alt holds off the
	steps edges snap to. Letting go of edges that cut off something drawn asks first.
-->
<script lang="ts">
	import { WORLD_SIDE_M } from '@map/doc';
	import ClippedText from '../components/clipped-text.svelte';
	import * as AlertDialog from '../components/ui/alert-dialog/index.js';
	import { Button } from '../components/ui/button/index.js';
	import { notify } from '../notify';
	import { READOUT } from '../styles/surfaces';
	import { cutOffWords, GRIPS, type Grip, gripAt, type SideLimit } from './edge-editing.svelte';
	import type { Editor } from './editor.svelte';
	import { formatDistance } from './scale';
	import { screenToWorld, worldToScreen } from './view';

	let { editor }: { editor: Editor } = $props();

	const METERS_PER_KM = 1000;
	/** Shift moves an edge this many steps at once. */
	const KEY_LEAP = 10;
	/** How far past the canvas a grip may stand and still be drawn. */
	const OFF_CANVAS_PX = 24;
	const RESIZE_WORLD = 'Drag to resize the world';
	const SIDES: Record<string, string> = { '-1,0': 'West', '1,0': 'East', '0,-1': 'North', '0,1': 'South' };

	let host = $state<HTMLDivElement>();
	let dragging = $state<{ grip: Grip; pointer: number }>();
	let hovered = $state(false);

	const edges = $derived(editor.edges);
	const shown = $derived(edges.shown);
	const active = $derived(editor.stage === 'terrain' && editor.canEdit);
	const screen = (x: number, y: number) => worldToScreen({ x, y }, editor.view, editor.bounds, editor.viewport);
	const corners = $derived({ from: screen(shown.minX, shown.minY), to: screen(shown.maxX, shown.maxY) });
	const keyOf = (grip: Grip) => `${grip.x},${grip.y}`;
	const grips = $derived(
		GRIPS.map((grip) => ({ grip, key: keyOf(grip), at: screen(gripAt(shown, grip).x, gripAt(shown, grip).y) })).filter(
			({ at }) =>
				at.x > -OFF_CANVAS_PX &&
				at.y > -OFF_CANVAS_PX &&
				at.x < editor.viewport.widthPx + OFF_CANVAS_PX &&
				at.y < editor.viewport.heightPx + OFF_CANVAS_PX,
		),
	);
	const moving = $derived(dragging !== undefined || edges.asked !== undefined);
	const cut = $derived(moving ? edges.cut : undefined);
	const sides = $derived([shown.maxX - shown.minX, shown.maxY - shown.minY]);
	/** The limit a side being dragged has reached, said as such: the least first. */
	const limit = $derived.by(() => {
		if (!moving) return undefined;
		if (sides.some((side) => side <= WORLD_SIDE_M.least)) return `Minimum size: ${formatDistance(WORLD_SIDE_M.least, editor.units)}`;
		if (sides.some((side) => side >= WORLD_SIDE_M.most)) return `Maximum size: ${formatDistance(WORLD_SIDE_M.most, editor.units)}`;
		return undefined;
	});
	const size = $derived(`${formatDistance(shown.maxX - shown.minX, editor.units)} by ${formatDistance(shown.maxY - shown.minY, editor.units)}`);

	function pageAt(event: PointerEvent) {
		const rect = host?.getBoundingClientRect();
		const local = rect ? { x: event.clientX - rect.left, y: event.clientY - rect.top } : { x: 0, y: 0 };
		return screenToWorld(local, editor.view, editor.bounds, editor.viewport);
	}

	function onpointerdown(event: PointerEvent, grip: Grip): void {
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		dragging = { grip, pointer: event.pointerId };
		edges.drag(grip, pageAt(event), !event.altKey);
	}

	function onpointermove(event: PointerEvent): void {
		if (dragging?.pointer === event.pointerId) edges.drag(dragging.grip, pageAt(event), !event.altKey);
	}

	function onpointerup(event: PointerEvent): void {
		if (dragging?.pointer !== event.pointerId) return;
		dragging = undefined;
		sayRefused(edges.release());
	}

	/** Says why letting go past a limit changed nothing. */
	function sayRefused(limit: SideLimit | undefined): void {
		if (limit === 'least') notify.info(`The world can’t be smaller than ${formatDistance(WORLD_SIDE_M.least, editor.units)} across.`);
		if (limit === 'most') notify.info(`The world can’t be larger than ${formatDistance(WORLD_SIDE_M.most, editor.units)} across.`);
	}

	function cancel(): void {
		dragging = undefined;
		edges.cancel();
	}

	/** Arrows move a side's edge outward or inward: West outward is left, North outward is up. */
	function onkeydown(event: KeyboardEvent, grip: Grip): void {
		if (event.key === 'Escape' && dragging) {
			event.stopPropagation();
			cancel();
			return;
		}
		const axis = grip.x !== 0 ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 };
		const toward = axis[event.key as keyof typeof axis];
		if (toward === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		const side = grip.x !== 0 ? grip.x : grip.y;
		sayRefused(edges.nudge(grip, toward * side * (event.shiftKey ? KEY_LEAP : 1)));
	}

	/** The canvas with the world's would-be edges cut out of it, for dimming what lies past them. */
	const beyond = $derived(
		`M0 0H${editor.viewport.widthPx}V${editor.viewport.heightPx}H0Z` +
			`M${corners.from.x} ${corners.from.y}H${corners.to.x}V${corners.to.y}H${corners.from.x}Z`,
	);
</script>

<div bind:this={host} class="pointer-events-none absolute inset-0" data-slot="edge-handles">
	{#if active}
		{#if moving || hovered}
			<svg class="absolute inset-0 size-full" aria-hidden="true">
				{#if moving}<path d={beyond} fill-rule="evenodd" class="fill-scrim" />{/if}
				<rect
					x={corners.from.x}
					y={corners.from.y}
					width={Math.max(0, corners.to.x - corners.from.x)}
					height={Math.max(0, corners.to.y - corners.from.y)}
					class="stroke-selection fill-none"
					stroke-width="1.5"
				/>
			</svg>
		{/if}
		{#each grips as { grip, key, at } (key)}
			<ClippedText text={RESIZE_WORLD} always>
				{#snippet element({ reveal })}
			<div
				{@attach reveal}
				role="slider"
				tabindex="0"
				aria-label="{SIDES[key]} edge"
				aria-orientation={grip.x !== 0 ? 'horizontal' : 'vertical'}
				aria-valuemin={WORLD_SIDE_M.least / METERS_PER_KM}
				aria-valuemax={WORLD_SIDE_M.most / METERS_PER_KM}
				aria-valuenow={Math.round((grip.x !== 0 ? shown.maxX - shown.minX : shown.maxY - shown.minY) / METERS_PER_KM)}
				aria-valuetext={size}
				class="border-selection bg-surface-raised focus-visible:outline-focus-ring pointer-events-auto absolute top-0 left-0 z-10 touch-none rounded-full border-2 shadow-foot focus-visible:outline-2 focus-visible:outline-offset-2 {grip.x !== 0 ? 'h-6 w-2 cursor-ew-resize' : 'h-2 w-6 cursor-ns-resize'}"
				style:transform="translate(calc({at.x}px - 50%), calc({at.y}px - 50%))"
				data-slot="edge-grip"
				onpointerdown={(event) => onpointerdown(event, grip)}
				{onpointermove}
				{onpointerup}
				onpointercancel={cancel}
				onpointerenter={() => (hovered = true)}
				onpointerleave={() => (hovered = false)}
				onkeydown={(event) => onkeydown(event, grip)}
			></div>
				{/snippet}
			</ClippedText>
		{/each}
		{#if moving}
			<div
				role="status"
				class="{READOUT} absolute top-0 left-0 z-10 flex flex-col px-2 py-1 text-xs whitespace-nowrap"
				style:transform="translate(calc({(corners.from.x + corners.to.x) / 2}px - 50%), calc({Math.max(corners.from.y, 0)}px + 0.75rem))"
			>
				<span class="tabular-nums">{size}</span>
				{#if limit}<span class="text-fg-muted">{limit}</span>{/if}
				{#if cut && !edges.beyond && cut.strokes + cut.places + cut.roads + cut.names > 0}
					<span class="text-danger-text">Hides {cutOffWords(cut)}</span>
				{/if}
			</div>
		{/if}
	{/if}
</div>

<AlertDialog.Root
	open={edges.asked !== undefined}
	onOpenChange={(open) => {
		if (!open) edges.cancel();
	}}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>Resize the world?</AlertDialog.Title>
			<AlertDialog.Description>
				{#if edges.asked}
					{cutOffWords(edges.asked.cut)} will be outside the world. They will be hidden, and will return if you make the world larger again.
				{/if}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
			<Button onclick={() => edges.confirm()}>Resize</Button>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
