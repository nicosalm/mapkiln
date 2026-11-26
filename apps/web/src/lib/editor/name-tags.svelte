<!--
	Names on the map until labels are drawn in it (PLAN D67): a tag where each name stands. An
	editing aid, never in the scene or an export. While pointing names things a tag is clicked
	to select its name, clicked twice to change it, and dragged to point it at another place
	(an area's name anywhere on that area's own ground); otherwise it stays out of the
	brush's way. Where the world is only viewed a tag is clicked
	to select its name, and nothing more. The outline panel lists the same names for assistive
	technology, so the tags are hidden from it.
-->
<script lang="ts">
	import { CLICK_SLOP_PX } from './config';
	import type { Editor } from './editor.svelte';
	import { toolById } from './tools';
	import { type Point, screenToWorld } from './view';

	let { editor }: { editor: Editor } = $props();

	/** A tag is drawn while it stands within this far of the canvas. */
	const OFFSCREEN_MARGIN_PX = 160;
	const PRIMARY_BUTTON = 0;

	let layer: HTMLDivElement;
	/** The tag under the pointer's press: where it was pressed, and where it has been taken. */
	let held = $state.raw<{ id: string; pointerId: number; from: Point; at: Point; dragged: boolean }>();

	const live = $derived(Boolean(toolById(editor.tool).points));
	const renamed = $derived(
		editor.naming && 'entityId' in editor.naming ? editor.naming.entityId : undefined,
	);
	const tags = $derived.by(() => {
		const { widthPx, heightPx } = editor.viewport;
		return editor.entities
			.filter((entity) => !editor.isUnplaced(entity) && entity.id !== renamed)
			.map((entity) => ({
				entity,
				at:
					held?.id === entity.id && held.dragged
						? held.at
						: editor.screenOf(editor.standing(entity)),
			}))
			.filter(
				({ at }) =>
					at.x > -OFFSCREEN_MARGIN_PX &&
					at.x < widthPx + OFFSCREEN_MARGIN_PX &&
					at.y > -OFFSCREEN_MARGIN_PX &&
					at.y < heightPx + OFFSCREEN_MARGIN_PX,
			);
	});

	/**
	 * A tag follows the map by a transform, on a layer of its own: moved by `left` and `top`,
	 * a dozen tags were laid out and painted again on every frame of a pan, over a millisecond
	 * of it. On a whole device pixel its text stays sharp.
	 */
	function onPixel(px: number): number {
		return Math.round(px * devicePixelRatio) / devicePixelRatio;
	}

	function local(event: PointerEvent): Point {
		const rect = layer.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	function pageAt(screen: Point): Point {
		return screenToWorld(screen, editor.view, editor.bounds, editor.viewport);
	}

	function onPointerDown(event: PointerEvent, id: string): void {
		// The press is the tag's: the map under it neither pans nor takes a click.
		event.stopPropagation();
		if (event.button !== PRIMARY_BUTTON) return;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		const at = local(event);
		held = { id, pointerId: event.pointerId, from: at, at, dragged: false };
	}

	/** Whether a press has traveled too far to be a click. */
	function traveled(from: Point, at: Point): boolean {
		return Math.hypot(at.x - from.x, at.y - from.y) > CLICK_SLOP_PX;
	}

	function onPointerMove(event: PointerEvent): void {
		if (!held || held.pointerId !== event.pointerId) return;
		event.stopPropagation();
		const at = local(event);
		// A tag is taken along only where its name may be pointed at another place.
		const taken = editor.canEdit && traveled(held.from, at);
		if (taken && !held.dragged) editor.startPlacing(held.id);
		held = { ...held, at, dragged: held.dragged || taken };
		if (held.dragged) editor.pointAt(pageAt(at));
	}

	function onPointerUp(event: PointerEvent): void {
		if (!held || held.pointerId !== event.pointerId) return;
		event.stopPropagation();
		const { id, from, at, dragged } = held;
		held = undefined;
		if (dragged) {
			editor.pointAt(undefined);
			void editor.placeAt(id, pageAt(at));
			return;
		}
		// A press that traveled without taking the tag along was no click on it.
		if (!traveled(from, at)) editor.select(id);
	}

	function onPointerCancel(): void {
		if (held?.dragged) editor.stopPlacing();
		held = undefined;
	}
</script>

<div bind:this={layer} class="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden="true">
	{#each tags as { entity, at } (entity.id)}
		<button
			type="button"
			tabindex="-1"
			data-name-tag={entity.id}
			class={[
				'bg-surface-raised/90 text-fg absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap shadow-sm will-change-transform select-none',
				live ? 'hover:bg-surface-hover pointer-events-auto' : 'opacity-70',
				live && (held?.id === entity.id && held.dragged ? 'cursor-grabbing' : 'cursor-pointer'),
				entity.id === editor.selectedId && 'border-selection ring-selection/40 ring-2',
			]}
			style:transform="translate({onPixel(at.x)}px, {onPixel(at.y)}px)"
			onpointerdown={(event) => onPointerDown(event, entity.id)}
			onpointermove={onPointerMove}
			onpointerup={onPointerUp}
			onpointercancel={onPointerCancel}
			ondblclick={() => editor.rename(entity.id)}
		>
			{entity.name}
		</button>
	{/each}
</div>
