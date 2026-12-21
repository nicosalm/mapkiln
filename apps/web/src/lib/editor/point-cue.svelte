<!--
	What a click would do, said beside the pointer while pointing names things: the name of
	what is under it, with its description under that where it has one (PLAN M6), or that it
	would be named, or whether the name being placed can go there.
	With the tool that puts settlements in hand it says what would be put, and on what; while
	one is moved, where it would go. With the tool that draws routes it says what a stroke
	begun there would run from, and what the one being drawn would run to.
-->
<script lang="ts">
	import { READOUT } from '../styles/surfaces.js';
	import { POINT_TAG_GAP_PX } from './config';
	import { plainText, readDescription } from './description-markdown';
	import type { Editor } from './editor.svelte';
	import KeyedText from './keyed-text.svelte';
	import { isSeeded, NAME_GROUPS, nounOf } from './names';
	import { formatDistance } from './scale';
	import { keyCap, SHORTCUTS } from './shortcuts';
	import ThingSummary from './thing-summary.svelte';
	import { toolAims, toolById } from './tools';
	import { worldToScreen } from './view';

	let { editor }: { editor: Editor } = $props();

	/** The cue sits just past the pointer, kept inside the canvas by at least its own size. */
	const OFFSET_PX = 14;
	const EDGE_MARGIN_PX = 160;

	let width = $state(0);
	let height = $state(0);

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
			const length = road.lengthM === undefined ? [] : [formatDistance(road.lengthM, editor.units)];
			return road.title === undefined
				? { text: road.label, ...(length.length > 0 ? { note: length.join() } : {}) }
				: { text: road.title, note: [road.noun, ...length].join(', ') };
		}
		const noun = nounOf(editor.content, top.thing);
		const named = editor.entity(top.entityId);
		return named ? { text: named.name, note: noun } : { text: `Name this ${noun}` };
	});
	/** What the world says of the named thing pointed at, where it says anything: read out under its name. */
	const described = $derived.by(() => {
		if (ghost || hold || !pointed || editor.placingId) return undefined;
		const [top] = pointed.found;
		if (!top) return undefined;
		return editor.entity(editor.routeListing(top.routeId)?.entityId ?? top.entityId)?.description;
	});
	const DETAILS_PROMPT = `${keyCap(SHORTCUTS.details)} Details`;

	/** The named thing pointed at, where the cue tells of one; its Details open from here. */
	const pointedEntity = $derived.by(() => {
		if (ghost || hold || !pointed || editor.placingId) return undefined;
		const [top] = pointed.found;
		if (!top) return undefined;
		return editor.entity(editor.routeListing(top.routeId)?.entityId ?? top.entityId);
	});
	/** The description as words alone, for a screen reader: each mention by the name it bears now. */
	const spoken = $derived(
		plainText(readDescription(described ?? []), (part) => editor.entity(part.mention)?.name ?? part.name),
	);
	const position = $derived.by(() => {
		if (ghost) {
			// Beside the mark as it would stand, clear of it: the pointer may be a snap's reach away.
			const reachM = editor.shapesReachM(ghost.classId);
			const at = editor.screenOf(ghost.stand);
			const clear = reachM * editor.pixelsPerMeter + POINT_TAG_GAP_PX;
			return within(at.x + clear, at.y + clear);
		}
		const beside = hold?.page ?? pointed?.page;
		if (!beside) return undefined;
		const at = worldToScreen(beside, editor.view, editor.bounds, editor.viewport);
		return within(at.x + OFFSET_PX, at.y + OFFSET_PX);
	});

	/** A corner for the cue kept inside the canvas, by its size where that is larger than the margins. */
	function within(x: number, y: number): { x: number; y: number } {
		return {
			x: Math.min(editor.viewport.widthPx - Math.max(EDGE_MARGIN_PX, width + OFFSET_PX), Math.max(0, x)),
			y: Math.min(editor.viewport.heightPx - Math.max(OFFSET_PX * 2, height + OFFSET_PX), Math.max(0, y)),
		};
	}
</script>

{#if cue && position}
	<div
		class="{READOUT} pointer-events-none absolute z-10 px-2 py-1 text-xs"
		style:left="{position.x}px"
		style:top="{position.y}px"
		bind:clientWidth={width}
		bind:clientHeight={height}
		aria-hidden="true"
		data-slot="point-cue"
	>
		<!-- No space stands after the words where nothing is said of the thing: the cue reads as its words alone. -->
		<div class="whitespace-nowrap">{cue.text}{#if cue.note}<span class="text-fg-muted">, {cue.note}</span>{/if}</div>{#if pointedEntity}<ThingSummary {editor} entity={pointedEntity} />{/if}{#if pointedEntity && editor.stage !== 'terrain'}
			<div class="text-fg-muted -mx-2 mt-1 border-t px-2 pt-1 leading-4" data-slot="point-cue-details"><KeyedText words={DETAILS_PROMPT} /></div>
		{/if}
	</div>
{/if}
<p class="sr-only" aria-live="polite">{cue ? `${cue.text}${cue.note ? `, ${cue.note}` : ''}${spoken ? `. ${spoken}` : ''}` : ''}</p>
