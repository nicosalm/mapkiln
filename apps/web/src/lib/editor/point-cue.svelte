<!--
	What a click would do, said beside the pointer while pointing names things: the name of
	what is under it, or that it would be named, or whether the name being placed can go there.
	With the tool that puts settlements in hand it says what would be put, and on what; while
	one is moved, where it would go. With the tool that draws routes it says what a stroke
	begun there would run from, and what the one being drawn would run to.
-->
<script lang="ts">
	import { FROSTED } from '../styles/surfaces.js';
	import { POINT_TAG_GAP_PX } from './config';
	import type { Editor } from './editor.svelte';
	import { isSeeded, NAME_GROUPS, nounOf } from './names';
	import { formatDistance } from './scale';
	import { toolAims, toolById } from './tools';
	import { worldToScreen } from './view';

	let { editor }: { editor: Editor } = $props();

	/** The cue sits just past the pointer, kept inside the canvas. */
	const OFFSET_PX = 14;
	const EDGE_MARGIN_PX = 160;

	const tool = $derived(toolById(editor.tool));
	const pointed = $derived(toolAims(tool) && !editor.naming ? editor.pointed : undefined);
	/** What would be put on the map, or moved, and where: said beside it. */
	const ghost = $derived(editor.naming ? undefined : editor.pointGhost);
	/** What an end of a route would hold on to: said beside it. */
	const hold = $derived(tool.draws ? editor.routeHold : undefined);
	/** What a mark stands on, as the world's content pack calls it. */
	const ON = $derived({
		course: `on the ${editor.content.watercourses[0]?.noun ?? NAME_GROUPS.watercourse.noun}`,
		coast: 'on the shore',
	});
	const cue = $derived.by(() => {
		if (ghost) {
			const moved = editor.entity(ghost.moving);
			const noun = editor.content.points.classes.find(({ id }) => id === ghost.classId)?.label;
			const text = moved ? `Move ${moved.name} here` : `${noun ?? 'Put'} here`;
			return ghost.on ? { text, note: ON[ghost.on] } : { text };
		}
		if (hold) {
			const held =
				'point' in hold.end
					? editor.entity(hold.end.point)?.name
					: `this ${editor.routeListing(hold.end.route)?.noun ?? editor.content.routes.noun}`;
			const drawn = editor.routeClass?.label;
			if (held === undefined || drawn === undefined) return undefined;
			return { text: `${drawn} ${editor.drawingRoute ? 'to' : 'from'} ${held}` };
		}
		if (!pointed) return undefined;
		const [top] = pointed.found;
		const placing = editor.entity(editor.placingId);
		if (placing) {
			if (top) return { text: `Place ${placing.name} here` };
			// A seed's name goes to any thing of its kind; an area's stays on that area's ground.
			return isSeeded(placing.type)
				? { text: `No ${NAME_GROUPS[placing.type].noun} here` }
				: { text: `Outside ${placing.name}` };
		}
		if (!top) return undefined;
		const road = editor.routeListing(top.routeId);
		if (road) {
			// A route has no name: it is told by what it runs between, and by how far that is.
			const length = road.lengthM === undefined ? [] : [formatDistance(road.lengthM)];
			return road.title === undefined
				? { text: road.label, ...(length.length > 0 ? { note: length.join() } : {}) }
				: { text: road.title, note: [road.noun, ...length].join(', ') };
		}
		const noun = nounOf(editor.content, top.thing);
		const named = editor.entity(top.entityId);
		return named ? { text: named.name, note: noun } : { text: `Name this ${noun}` };
	});
	const position = $derived.by(() => {
		if (ghost) {
			// Beside the mark as it would stand, clear of it: the pointer may be a snap's reach away.
			const reachM = editor.shapesReachM(ghost.classId);
			const at = editor.screenOf(ghost.stand);
			const clear = reachM * editor.pixelsPerMeter + POINT_TAG_GAP_PX;
			return {
				x: Math.min(editor.viewport.widthPx - EDGE_MARGIN_PX, Math.max(0, at.x + clear)),
				y: Math.min(editor.viewport.heightPx - OFFSET_PX * 2, Math.max(0, at.y + clear)),
			};
		}
		const beside = hold?.page ?? pointed?.page;
		if (!beside) return undefined;
		const at = worldToScreen(beside, editor.view, editor.bounds, editor.viewport);
		return {
			x: Math.min(editor.viewport.widthPx - EDGE_MARGIN_PX, Math.max(0, at.x + OFFSET_PX)),
			y: Math.min(editor.viewport.heightPx - OFFSET_PX * 2, Math.max(0, at.y + OFFSET_PX)),
		};
	});
</script>

{#if cue && position}
	<div
		class="{FROSTED} text-fg pointer-events-none absolute z-10 rounded-md border px-2 py-1 text-xs whitespace-nowrap shadow-sm"
		style:left="{position.x}px"
		style:top="{position.y}px"
		aria-hidden="true"
		data-slot="point-cue"
	>
		{cue.text}{#if cue.note}<span class="text-fg-muted">, {cue.note}</span>{/if}
	</div>
{/if}
<p class="sr-only" aria-live="polite">{cue ? `${cue.text}${cue.note ? `, ${cue.note}` : ''}` : ''}</p>
