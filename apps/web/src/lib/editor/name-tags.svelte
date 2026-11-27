<!--
	Names on the map until labels are drawn in it (PLAN D67): a tag where each name stands. An
	editing aid, never in the scene or an export. While pointing names things a tag is clicked
	to select its name, clicked twice to change it, and dragged to point it at another place
	(an area's name anywhere on that area's own ground; a settlement's takes the settlement
	along); otherwise it stays out of the brush's way. The name of a settlement or a site
	stands beside its mark. Where the world is only viewed a tag is clicked
	to select its name, and nothing more. The outline panel lists the same names for assistive
	technology, so the tags are hidden from it.
-->
<script lang="ts">
	import {
		CLICK_SLOP_PX,
		MOST_MARK_TAGS,
		POINT_TAG_GAP_PX,
		TAG_ANCHOR_STEP_PX,
	} from './config';
	import type { Editor } from './editor.svelte';
	import { toolAims, toolById } from './tools';
	import { type Point, screenToWorld } from './view';

	let { editor }: { editor: Editor } = $props();

	/** A tag is drawn while it stands within this far of the canvas. */
	const OFFSCREEN_MARGIN_PX = 160;
	const PRIMARY_BUTTON = 0;

	let layer: HTMLDivElement;
	/**
	 * The tag under the pointer's press: where it was pressed, where it has been taken, and for
	 * the tag of a mark, where on the canvas that mark stood: the mark goes as far as the tag.
	 */
	let held = $state.raw<{
		id: string;
		pointerId: number;
		from: Point;
		at: Point;
		dragged: boolean;
		mark?: Point;
	}>();

	const live = $derived(toolAims(toolById(editor.tool)));
	const renamed = $derived(
		editor.naming && 'entityId' in editor.naming ? editor.naming.entityId : undefined,
	);
	/** The mark being moved, and where it would stand: its name goes with it. */
	const moved = $derived(editor.pointGhost?.moving ? editor.pointGhost : undefined);

	/**
	 * Every name that stands on the map, with where it is drawn on the page and, for the name
	 * of a mark, how far that mark reaches. Nothing here follows the view: the ground under a
	 * name is read when the map or the names change, not on every frame.
	 */
	const stood = $derived(
		editor.entities
			.filter((entity) => !editor.isUnplaced(entity) && entity.id !== renamed)
			.map((entity) => ({
				entity,
				page: editor.pageOf(editor.standing(entity)),
				reachM: editor.tagOffsetM(entity),
			})),
	);

	/**
	 * The tags are laid out from a point near the view's middle: the nearest of a grid of
	 * points `TAG_ANCHOR_STEP_PX` apart on screen. A pan then moves them all by one transform,
	 * `shift`, and they are laid out again only once it has carried the view to another point
	 * of the grid. Moved one by one, each tag in view cost a frame of a pan some 30 µs: 1,500
	 * of them, 43 ms.
	 */
	const pixelsPerMeter = $derived(editor.pixelsPerMeter);
	const anchorX = $derived(anchored(editor.view.centerX, pixelsPerMeter));
	const anchorY = $derived(anchored(editor.view.centerY, pixelsPerMeter));
	const shift = $derived({
		x: onPixel((anchorX - editor.view.centerX) * pixelsPerMeter),
		y: onPixel((anchorY - editor.view.centerY) * pixelsPerMeter),
	});

	function anchored(center: number, perMeter: number): number {
		return (Math.round((center * perMeter) / TAG_ANCHOR_STEP_PX) * TAG_ANCHOR_STEP_PX) / perMeter;
	}

	interface Tag {
		entity: (typeof stood)[number]['entity'];
		/** Where the tag stands on the canvas with the view at its anchor. */
		at: Point;
		/** Whether it stands beside a mark, not on the point it names. */
		beside: boolean;
		reachM: number | undefined;
	}

	const tags = $derived.by(() => {
		const { widthPx, heightPx } = editor.viewport;
		// A pan moves the tags up to half a step before they are laid out again.
		const margin = OFFSCREEN_MARGIN_PX + TAG_ANCHOR_STEP_PX / 2;
		const inView: Tag[] = [];
		for (const { entity, page, reachM } of stood) {
			const beside = reachM !== undefined;
			// A mark's name goes with the mark while it is moved.
			const on = beside && moved?.moving === entity.id ? editor.pageOf(moved.stand) : page;
			let x = widthPx / 2 + (on.x - anchorX) * pixelsPerMeter;
			let y = heightPx / 2 + (on.y - anchorY) * pixelsPerMeter;
			if (beside) x += reachM * pixelsPerMeter + POINT_TAG_GAP_PX;
			else if (held?.id === entity.id && held.dragged) {
				x = held.at.x - shift.x;
				y = held.at.y - shift.y;
			}
			if (x > -margin && x < widthPx + margin && y > -margin && y < heightPx + margin) {
				inView.push({ entity, at: { x, y }, beside, reachM });
			}
		}
		return legible(inView);
	});

	/**
	 * The tags there is room to read. Marks may stand in view by the hundred: past
	 * `MOST_MARK_TAGS` of them, only the largest marks keep their names, and the one selected
	 * or being moved. Labels (M4) will choose by importance; until then a mark's size says it.
	 */
	function legible(inView: Tag[]): Tag[] {
		const marks = inView.filter(({ beside }) => beside);
		if (marks.length <= MOST_MARK_TAGS) return inView;
		const kept = new Set(
			marks
				.sort(
					(a, b) =>
						(b.reachM ?? 0) - (a.reachM ?? 0) ||
						(a.entity.id < b.entity.id ? -1 : a.entity.id > b.entity.id ? 1 : 0),
				)
				.slice(0, MOST_MARK_TAGS)
				.map(({ entity }) => entity.id),
		);
		return inView.filter(
			({ entity, beside }) =>
				!beside ||
				kept.has(entity.id) ||
				entity.id === editor.selectedId ||
				entity.id === moved?.moving,
		);
	}

	/**
	 * Tags follow the map by transforms, never by `left` and `top`, which laid them out and
	 * painted them again on every frame of a pan. On a whole device pixel their text stays
	 * sharp.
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
		const entity = editor.entity(id);
		const isMark = entity !== undefined && editor.tagOffsetM(entity) !== undefined;
		held = {
			id,
			pointerId: event.pointerId,
			from: at,
			at,
			dragged: false,
			...(isMark ? { mark: editor.screenOf(editor.standing(entity)) } : {}),
		};
	}

	/** Where on the canvas what the tag stands for is taken to: a mark goes as far as its tag has. */
	function taken({ from, at, mark }: NonNullable<typeof held>): Point {
		return mark ? { x: mark.x + at.x - from.x, y: mark.y + at.y - from.y } : at;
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
		const moved = editor.canEdit && traveled(held.from, at);
		if (moved && !held.dragged) editor.startPlacing(held.id);
		held = { ...held, at, dragged: held.dragged || moved };
		if (held.dragged) editor.aimPlacing(pageAt(taken(held)), event.altKey);
	}

	function onPointerUp(event: PointerEvent): void {
		if (!held || held.pointerId !== event.pointerId) return;
		event.stopPropagation();
		const { id, from, at, dragged } = held;
		const to = pageAt(taken(held));
		held = undefined;
		if (dragged) {
			editor.pointAt(undefined);
			void editor.placeAt(id, to, event.altKey);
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
	<div
		class="absolute top-0 left-0 will-change-transform"
		style:transform="translate({shift.x}px, {shift.y}px)"
		data-slot="name-tags"
	>
		{#each tags as { entity, at, beside } (entity.id)}
			<button
				type="button"
				tabindex="-1"
				data-name-tag={entity.id}
				class={[
					'bg-surface-raised/90 text-fg absolute top-0 left-0 -translate-y-1/2 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap shadow-sm select-none',
					!beside && '-translate-x-1/2',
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
</div>
