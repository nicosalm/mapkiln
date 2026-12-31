<script lang="ts">
	import { type StrokeSample, type Summit, strokeShape } from '@map/engine';
	import type { PieceArtSet } from '@map/pieces';
	import { type Band, MapRenderer, type Outline } from '@map/render-pixi';
	import type { ColorScheme, Scene } from '@map/scene';
	import { markReachM } from '@map/scene';
	import { FACE_STYLES, faceIdOf } from '@map/text';
	import { onMount, untrack } from 'svelte';
	import { Tween } from 'svelte/motion';
	import { devicePixelRatio } from 'svelte/reactivity/window';
	import { tellFailure } from '../errors/failures-told';
	import { FROSTED } from '../styles/surfaces.js';
	import { type CanvasTokens, readCanvasTokens, toCss, toHex } from '../theme/canvas-tokens';
	import { durationMs } from '../theme/duration';
	import { shownScheme } from '../theme/scheme';
	import BendHandles from './bend-handles.svelte';
	import CannotDraw from './cannot-draw.svelte';
	import {
		CLICK_SLOP_PX,
		DOUBLE_CLICK_MS,
		DOUBLE_TAP_PX,
		GHOST_MARK_ALPHA,
		GHOST_NAME_ALPHA,
		GRID_LINE_ALPHA,
		GRID_LINE_WIDTH_PX,
		KEY_POINTER_LEAP_PX,
		KEY_POINTER_STEP_PX,
		MOUSE_PRESSURE,
		POINTED_AGAIN_MS,
		SNAP_RING_GAP_PX,
		SNAP_RING_WIDTH_PX,
	} from './config';
	import EdgeHandles from './edge-handles.svelte';
	import type { Editor } from './editor.svelte';
	import { faces } from './faces';
	import { symbolArt } from './flags';
	import NameBar from './name-bar.svelte';
	import NameField from './name-field.svelte';
	import { isArea } from './names';
	import OverviewFlags from './overview-flags.svelte';
	import PeakBar from './peak-bar.svelte';
	import PeakSizeHandle from './peak-size-handle.svelte';
	import { pieceArt } from './piece-art';
	import { GESTURES, type GestureInput, Pinch, pinchesByGesture, TOUCH, TrackpadPinch } from './pinch';
	import PointCue from './point-cue.svelte';
	import ReachHandle from './reach-handle.svelte';
	import { asSet } from './readable-names';
	import RouteBar from './route-bar.svelte';
	import { keyName, SHORTCUTS } from './shortcuts';
	import TappedThing from './tapped-thing.svelte';
	import { toolAims, toolBrushes, toolById, toolNoun, toolTakesKeys } from './tools';
	import { clearMiddle, type Point, panBy, screenToWorld, worldToScreen } from './view';
	import { Wheel } from './wheel';

	let {
		editor,
		spaceHeld,
		embedded = false,
		takenPx = 0,
		wheelZooms = !embedded,
		onopened,
		onundrawable,
	}: {
		editor: Editor;
		spaceHeld: boolean;
		/** Set in a page that scrolls (the landing page's, PLAN D94): the world's edges hold. */
		embedded?: boolean;
		/** How much of the canvas's right side the page's own cards take: a name is typed clear of it. */
		takenPx?: number;
		/**
		 * Whether the wheel zooms the map. Where it does not, it scrolls the page, and the map
		 * zooms only with Ctrl or Command, as a pinch does.
		 */
		wheelZooms?: boolean;
		/** The map has appeared, whole: called in the frame that first shows it. */
		onopened?: () => void;
		/** This browser cannot draw a map at all. */
		onundrawable?: () => void;
	} = $props();

	/**
	 * The brush's trail is a veil in the theme's strongest tone (dark on a light theme, light on
	 * a dark one): it shows on paper, on colored land and on the sea's bands alike, where a
	 * tint of one hue vanished on ground of its own color.
	 */
	const TRAIL_ALPHA = 0.28;
	const CURSOR_WIDTH_PX = 1.25;
	const MEASURE_WIDTH_PX = 1.5;
	const MEASURE_TICK_PX = 10;
	const PRIMARY_BUTTON = 0;
	const MIDDLE_BUTTON = 1;
	/**
	 * The outline of what is selected or pointed at is a line with a halo of the theme's
	 * opposite tone under it, so it holds on water and land of any color; what is only
	 * pointed at is drawn finer and fainter in the same color, as what a click would select.
	 */
	const OUTLINE = {
		chosen: { widthPx: 2, alpha: 1 },
		pointed: { widthPx: 1.5, alpha: 0.75 },
		haloPx: 2,
		haloAlpha: 0.7,
	} as const;
	/**
	 * A road, a trail or a river is lit by a band under it, this far past its ink and rim on either side:
	 * a line over it would hide its ink, and a trail's dashes.
	 */
	const BAND = { chosenPx: 2.5, pointedPx: 1.5, alpha: 0.7 } as const;
	/** The ways the arrow keys move the keyboard's pointer. */
	const KEY_MOVES: Record<string, readonly [number, number]> = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1],
	};
	const KEYS_HINT_ID = 'map-canvas-keys';
	/**
	 * The ring round the map while it has the keyboard, in two tones as the keyboard's pointer is:
	 * the focus ring's own at the edge and the surface's inside it. A style's open sea may be
	 * either tone, and never both.
	 */
	const KEYBOARD_RING =
		'focus:outline-focus-ring outline-offset-[-2px] focus:outline-2 focus:after:pointer-events-none focus:after:absolute focus:after:inset-0.5 focus:after:z-10 focus:after:border-2 focus:after:border-surface';

	let host: HTMLDivElement;
	let renderer = $state.raw<MapRenderer>();
	/** Whether the renderer could not start here: the map cannot be drawn in this browser. */
	let cannotDraw = $state(false);
	let tokens = $state.raw<CanvasTokens>();
	/** Where the pointer is on the canvas, in pixels. The map may move under it. */
	let pointer = $state.raw<Point>();
	/** Whether it is over the map itself, and not over a card on it, and whether Alt was held there. */
	let pointerOnMap = false;
	let pointerWithAlt = false;
	/** The point of the page under it. */
	const cursor = $derived(pointer && pageAt(pointer));
	/** Where the pointer last was on the screen: Alt pressed or let go reads it. */
	let cursorClient: { clientX: number; clientY: number } | undefined;
	/**
	 * The keyboard's pointer, in canvas pixels: shown once an arrow key moves it, gone when the
	 * mouse moves or the canvas loses the keyboard.
	 */
	let keyPointer = $state.raw<Point>();
	/**
	 * Whether the map is being used from the keyboard, which is when the ring shows. The browser's
	 * own `:focus-visible` cannot tell: it matches from the moment Enter gives a name until the map
	 * loses the keyboard, though the name was begun and followed by the mouse.
	 */
	let byKeys = $state(false);
	let drag = $state.raw<{
		kind: 'paint' | 'route' | 'pan' | 'measure' | 'point' | 'move' | 'name' | 'hold' | 'peak' | 'bend' | 'piece';
		pointerId: number;
		last: Point;
		from: Point;
		/** The settlement or site the press began on: a press that travels takes it along. */
		markId?: string;
		/** The piece the press began on: a press that travels picks it up. */
		pieceId?: string;
		/**
		 * The area whose name the press began on: a press that travels takes the name along, to
		 * point it at another thing of its type or put it elsewhere on its ground.
		 */
		nameId?: string;
		/**
		 * How far from the press its mark is drawn, in canvas pixels: pressed on its name, the
		 * mark keeps that far from the pointer as it is taken along.
		 */
		grip?: Point;
		/**
		 * The settlement's, site's, river's or road's name the press began on: a press that
		 * travels takes the name in hand, to put it elsewhere round its mark or along its line.
		 */
		holdId?: string;
		/** How far from the press the middle of that name is, in canvas pixels: it keeps so as it is taken. */
		nameGrip?: Point;
		/** The peak the press began on, with the Peak tool: a press that travels moves it. */
		peak?: Summit;
		/** The ground of the selected road's line the press began on: a press that travels puts a bend there. */
		bend?: Point;
	}>();
	/** The stroke on the ground (what it paints) and on the page (where it is drawn). */
	let samples: StrokeSample[] = [];
	let pageSamples: StrokeSample[] = [];
	let pressureSensitive = false;

	const scheme = $derived(shownScheme());
	const activeTool = $derived(spaceHeld ? toolById('pan') : toolById(editor.tool));
	const ppm = $derived(editor.pixelsPerMeter);
	const hasScene = $derived(editor.scene !== undefined);
	const overviewShown = $derived(editor.overviewShown);
	/** How far the overview has taken the place of the names as set, from 0 to 1. */
	const overview = new Tween(0);
	/**
	 * What the map is drawn with beside its scene, each once it is read, or could not be: a map opens
	 * without what cannot be read.
	 */
	const settled = $state({ faces: false, pieces: false, symbols: false });
	/** Whether the map has appeared. Until it does, neither the canvas nor the flags over it show (PLAN D124). */
	let opened = $state(false);
	const insideWorld = $derived(cursor === undefined || editor.canPaintAt(cursor));
	/** Whether a click now would do something: there is a thing to name, select or place a name on. */
	const pointsAtSomething = $derived((editor.pointed?.found.length ?? 0) > 0);
	/**
	 * Whether a press here would take something along, as a press asks it (`onPointerDown`): a
	 * settlement or a site by its mark, or a name by its label.
	 */
	const grabs = $derived.by(() => {
		if (!cursor || !editor.canEdit || activeTool.peaks || !toolAims(activeTool)) return false;
		if (editor.pieces.at(cursor) !== undefined) return true;
		if (activeTool.stands) return false;
		if (editor.markAt(cursor, false)) return true;
		// The overview sets each name round the middle of its area wherever it is put, so there a name stays put.
		if (editor.overviewShown) return false;
		const named = editor.entity(editor.labelAt(cursor)?.provenance[0]);
		return named !== undefined && (isArea(named.type) || editor.takesInHand(named.type));
	});
	/** The ring of the brush in hand, on the canvas: as wide as what a press would paint. */
	const brushRing = $derived(
		pointer && insideWorld && toolBrushes(activeTool)
			? { ...pointer, radiusPx: editor.brush.paintPx / 2 }
			: undefined,
	);
	const draggedName = $derived(drag?.nameId ? editor.entity(drag.nameId)?.name : undefined);
	const cursorStyle = $derived.by(() => {
		if (
			drag?.kind === 'pan' ||
			drag?.kind === 'move' ||
			drag?.kind === 'name' ||
			drag?.kind === 'hold' ||
			drag?.kind === 'peak' ||
			drag?.kind === 'bend' ||
			drag?.kind === 'piece'
		) {
			return 'grabbing';
		}
		// Over a peak a click selects it and a drag moves it.
		if (activeTool.peaks) return editor.peaks.pointed ? (editor.canEdit ? 'grab' : 'pointer') : 'default';
		if (toolBrushes(activeTool)) return insideWorld ? 'none' : 'not-allowed';
		if (activeTool.measures) return 'crosshair';
		if (activeTool.stands) {
			// Over a piece a click selects it and a drag carries it; elsewhere a click puts one down.
			if (grabs) return 'grab';
			return insideWorld && editor.canEdit ? 'none' : 'not-allowed';
		}
		if (activeTool.places) {
			// Over a mark a click selects it and a drag moves it; elsewhere in the world it puts what
			// is chosen. The press asks no more than this, so the two agree before the ghost is shown.
			if (grabs) return 'grab';
			if (pointsAtSomething) return 'pointer';
			return insideWorld && editor.canEdit ? 'crosshair' : 'not-allowed';
		}
		if (!activeTool.points) return 'grab';
		// On the selected road's line a drag puts a bend in it.
		if (cursor && editor.bendAt(cursor)) return 'grab';
		if (pointsAtSomething) return grabs ? 'grab' : 'pointer';
		return editor.placingId ? 'not-allowed' : 'default';
	});

	function localPoint(event: Pick<MouseEvent, 'clientX' | 'clientY'>): Point {
		const rect = host.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	function pageAt(screen: Point): Point {
		return screenToWorld(screen, editor.view, editor.bounds, editor.viewport);
	}

	function worldPoint(event: PointerEvent): Point {
		return pageAt(localPoint(event));
	}

	/** Where the mark being taken along is drawn: as far from the pointer as it was at the press. */
	function gripped(event: PointerEvent): Point {
		const at = localPoint(event);
		const grip = drag?.grip ?? { x: 0, y: 0 };
		return pageAt({ x: at.x + grip.x, y: at.y + grip.y });
	}

	/** Where the middle of the name in hand is taken: as far from the pointer as it was at the press. */
	function heldAt(event: { clientX: number; clientY: number }): Point {
		const rect = host.getBoundingClientRect();
		const grip = drag?.nameGrip ?? { x: 0, y: 0 };
		return pageAt({ x: event.clientX - rect.left + grip.x, y: event.clientY - rect.top + grip.y });
	}

	function addSamples(event: PointerEvent): void {
		const events = event.getCoalescedEvents?.() ?? [event];
		for (const e of events.length > 0 ? events : [event]) {
			const page = worldPoint(e);
			const ground = editor.groundPoint(page);
			const pressure = pressureSensitive ? e.pressure : MOUSE_PRESSURE;
			samples.push({ x: ground.x, y: ground.y, pressure });
			pageSamples.push({ x: page.x, y: page.y, pressure });
		}
	}

	function brushOptions() {
		return {
			diameterM: editor.brush.paintPx / ppm,
			pressureSensitive,
			closeDistanceM: editor.brush.closePx / ppm,
		};
	}

	/**
	 * Whether an event is the map's own: the canvas holds the name being typed and the names'
	 * tags too, and what happens in those is theirs.
	 */
	function onMap(event: Event): boolean {
		return event.target === host || event.target instanceof HTMLCanvasElement;
	}

	const pinch = new Pinch();
	const trackpadPinch = new TrackpadPinch();
	const wheel = new Wheel();
	/** Where a finger tapped what is selected. Nothing once the mouse is used. */
	let tapped = $state.raw<Point>();
	/** Where and when a finger last tapped the map, to tell a double tap. */
	let lastTap: { at: Point; ms: number } | undefined;
	/** When a double tap last zoomed in. Some browsers send a double click for it as well. */
	let tappedTwiceMs = Number.NEGATIVE_INFINITY;

	/** Whether a tap is the second of a double tap. */
	function isSecondTap(at: Point, ms: number): boolean {
		const first = lastTap;
		const second =
			first !== undefined &&
			ms - first.ms <= DOUBLE_CLICK_MS &&
			Math.hypot(at.x - first.at.x, at.y - first.at.y) <= DOUBLE_TAP_PX;
		lastTap = second ? undefined : { at, ms };
		return second;
	}

	function onPointerDown(event: PointerEvent): void {
		byKeys = false;
		if (!onMap(event)) return;
		editor.mapPressed();
		if (event.pointerType !== TOUCH) tapped = undefined;
		else {
			// A second finger makes the two a pinch: what the first began is given up, as one gesture.
			if (pinch.down(event.pointerId, localPoint(event))) {
				cancelStroke();
				host.setPointerCapture(event.pointerId);
				return;
			}
			if (pinch.holds) return;
		}
		const primary = event.button === PRIMARY_BUTTON;
		const measuring = primary && Boolean(activeTool.measures);
		const brushing = toolBrushes(activeTool);
		const pointing = primary && toolAims(activeTool) && !brushing;
		const panning = event.button === MIDDLE_BUTTON || (primary && !brushing && !measuring && !pointing);
		const painting = primary && Boolean(activeTool.paints) && editor.canPaintAt(worldPoint(event));
		// A route begins where the brush is pressed, on what it touches there; none beyond the world.
		const drawing =
			primary && Boolean(activeTool.draws) && editor.beginRoute(worldPoint(event), event.altKey);
		if (!panning && !painting && !drawing && !measuring && !pointing) return;
		host.setPointerCapture(event.pointerId);
		const at = localPoint(event);
		// The mark itself takes its settlement along; its name, the name alone. The Peak tool
		// takes neither: a press on a name over a peak means the peak.
		const naming = pointing && !activeTool.peaks;
		const pieceId = naming ? editor.pieces.at(worldPoint(event)) : undefined;
		const foot = pieceId === undefined ? undefined : editor.pieces.footAt(pieceId);
		const footAt = foot && worldToScreen(foot, editor.view, editor.bounds, editor.viewport);
		const mark = naming && !pieceId && !activeTool.stands ? editor.markAt(worldPoint(event), false) : undefined;
		const pressed = mark?.provenance[0];
		const drawnAt = footAt ?? (mark && editor.screenOf(mark));
		const label = naming && !mark && !pieceId && !activeTool.stands ? editor.labelAt(worldPoint(event)) : undefined;
		const peak = pointing && activeTool.peaks ? editor.peaks.pointed : undefined;
		const bend = pointing && activeTool.points && !mark && !label && !pieceId ? editor.bendAt(worldPoint(event)) : undefined;
		const named = editor.overviewShown ? undefined : editor.entity(label?.provenance[0]);
		// A name is put where its middle is at the size the map sets it, however large it is drawn.
		const middle = label && editor.labelMiddle(asSet(label));
		drag = {
			kind: painting ? 'paint' : drawing ? 'route' : measuring ? 'measure' : pointing ? 'point' : 'pan',
			pointerId: event.pointerId,
			last: at,
			from: at,
			...(pressed ? { markId: pressed } : {}),
			...(pieceId ? { pieceId } : {}),
			...(drawnAt ? { grip: { x: drawnAt.x - at.x, y: drawnAt.y - at.y } } : {}),
			...(named && isArea(named.type) ? { nameId: named.id } : {}),
			...(named && middle && editor.takesInHand(named.type)
				? { holdId: named.id, nameGrip: { x: middle.x - at.x, y: middle.y - at.y } }
				: {}),
			...(peak ? { peak } : {}),
			...(bend ? { bend } : {}),
		};
		if (measuring) editor.startMeasure(worldPoint(event));
		if (painting) {
			editor.beginStroke(activeTool);
			pressureSensitive = event.pointerType === 'pen';
			samples = [];
			pageSamples = [];
			addSamples(event);
			editor.trail.draw(strokeShape(pageSamples, brushOptions()));
		}
	}

	/** Says what the tool in hand would do at a point of the page; off the map, nothing. */
	function aim(over: Point | undefined, free: boolean): void {
		if (activeTool.peaks) editor.peaks.aim(over);
		if (activeTool.points) editor.pointAt(over);
		if (activeTool.places) editor.aimPoint(over, free);
		if (activeTool.stands) {
			editor.pieces.aim(over);
			editor.pointAt(over && editor.pieces.at(over) ? over : undefined);
		}
		if (activeTool.draws) editor.aimRoute(over, free);
	}

	function onPointerMove(event: PointerEvent): void {
		if (event.pointerType === TOUCH) {
			const step = pinch.move(event.pointerId, localPoint(event));
			if (step) {
				editor.view = panBy(editor.view, step.to.x - step.from.x, step.to.y - step.from.y, editor.bounds, editor.viewport);
				editor.zoomBy(step.factor, step.to);
			}
			if (pinch.holds) return;
		}
		// A browser also says that the pointer moved when what lies under it did.
		if (event.movementX !== 0 || event.movementY !== 0) editor.mapTouched();
		pointer = localPoint(event);
		pointerOnMap = onMap(event);
		pointerWithAlt = event.altKey;
		const over = pageAt(pointer);
		cursorClient = { clientX: event.clientX, clientY: event.clientY };
		editor.world.room?.point(onMap(event) ? editor.groundPoint(over) : undefined);
		// The pointer takes over from the keyboard's: a route that was drawing is given up, and a
		// line being measured ends where the keyboard left it.
		if (keyPointer && !drag && editor.drawingRoute) editor.cancelStroke();
		if (keyPointer && !drag) editor.endMeasure();
		keyPointer = undefined;
		byKeys = false;
		if (!drag || drag.pointerId !== event.pointerId) {
			aim(pointerOnMap ? over : undefined, pointerWithAlt);
			return;
		}
		const now = localPoint(event);
		// A press that travels is no click: on a settlement or a site it takes that along, and
		// with nothing to drag it moves the map.
		if (
			drag.kind === 'point' &&
			Math.hypot(now.x - drag.from.x, now.y - drag.from.y) > CLICK_SLOP_PX
		) {
			const carries = drag.pieceId !== undefined && editor.pickUpPiece(drag.pieceId);
			const moves = drag.markId !== undefined && editor.canEdit;
			const names = drag.nameId !== undefined && editor.canEdit;
			const holds = drag.holdId !== undefined && editor.canEdit;
			const lifts = drag.peak !== undefined && editor.canEdit;
			const bends = drag.bend !== undefined && editor.canEdit;
			drag = {
				...drag,
				kind: carries ? 'piece' : moves ? 'move' : names ? 'name' : holds ? 'hold' : lifts ? 'peak' : bends ? 'bend' : 'pan',
			};
			editor.pointAt(undefined);
			editor.aimPoint(undefined);
			editor.pieces.aim(undefined);
			if (lifts && drag.peak) editor.peaks.startDrag(drag.peak, pageAt(drag.from));
			if (moves && drag.markId) editor.startMoving(drag.markId);
			if (names && drag.nameId) editor.startPlacing(drag.nameId);
			if (holds && drag.holdId) editor.takeName(drag.holdId);
			if (drag.kind === 'bend' && drag.bend) editor.bends.start(undefined, drag.bend);
		}
		if (drag.kind === 'bend') {
			editor.bends.drag(editor.groundPoint(worldPoint(event)));
			return;
		}
		if (drag.kind === 'hold') {
			void editor.aimName(heldAt(event), event.altKey);
			return;
		}
		if (drag.kind === 'peak') {
			editor.peaks.drag(worldPoint(event));
			return;
		}
		if (drag.kind === 'piece') {
			editor.pieces.carry(gripped(event));
			return;
		}
		if (drag.kind === 'move') {
			editor.aimPoint(gripped(event), event.altKey);
			return;
		}
		if (drag.kind === 'name') {
			drag = { ...drag, last: now };
			editor.aimPlacing(worldPoint(event), event.altKey);
			return;
		}
		if (drag.kind === 'pan') {
			editor.view = panBy(editor.view, now.x - drag.last.x, now.y - drag.last.y, editor.bounds, editor.viewport);
			drag = { ...drag, last: now };
			return;
		}
		if (drag.kind === 'measure') {
			editor.moveMeasure(worldPoint(event), event.shiftKey);
			return;
		}
		if (drag.kind === 'point') return;
		if (drag.kind === 'route') {
			const events = event.getCoalescedEvents?.() ?? [];
			editor.extendRoute((events.length > 0 ? events : [event]).map(worldPoint), event.altKey);
			return;
		}
		addSamples(event);
		editor.trail.draw(strokeShape(pageSamples, brushOptions()));
	}

	function onPointerUp(event: PointerEvent): void {
		if (event.pointerType === TOUCH) pinch.up(event.pointerId);
		if (!drag || drag.pointerId !== event.pointerId) return;
		if (drag.kind === 'measure') {
			editor.endMeasure();
			drag = undefined;
			return;
		}
		if (drag.kind === 'piece') {
			editor.pieces.carry(gripped(event));
			drag = undefined;
			editor.pieces.putDown();
			return;
		}
		if (drag.kind === 'move') {
			const to = gripped(event);
			drag = undefined;
			void editor.dropMoving(to, event.altKey);
			return;
		}
		if (drag.kind === 'name' && drag.nameId) {
			const { nameId } = drag;
			drag = undefined;
			editor.pointAt(undefined);
			void editor.placeAt(nameId, worldPoint(event), event.altKey);
			return;
		}
		if (drag.kind === 'hold') {
			const at = heldAt(event);
			drag = undefined;
			void editor.dropName(at, event.altKey);
			return;
		}
		if (drag.kind === 'peak') {
			drag = undefined;
			editor.peaks.drop(worldPoint(event));
			return;
		}
		if (drag.kind === 'bend') {
			drag = undefined;
			editor.bends.drop(editor.groundPoint(worldPoint(event)));
			return;
		}
		if (drag.kind === 'point') {
			drag = undefined;
			if (event.pointerType === TOUCH && !editor.canEdit && isSecondTap(localPoint(event), event.timeStamp)) {
				tappedTwiceMs = event.timeStamp;
				editor.zoomInAt(localPoint(event));
				return;
			}
			if (activeTool.peaks) void editor.peaks.click(worldPoint(event));
			else if (activeTool.places) void editor.putPointAt(worldPoint(event), event.altKey);
			else if (activeTool.stands) editor.putPieceAt(worldPoint(event));
			else if (event.pointerType === TOUCH) void tap(localPoint(event));
			else void editor.clickAt(worldPoint(event));
			return;
		}
		if (drag.kind === 'route') {
			drag = undefined;
			editor.endRoute(worldPoint(event), event.altKey);
			return;
		}
		if (drag.kind === 'paint' && activeTool.paints && samples.length > 0) {
			// The band the brush drew, and its inside once the outline closed, is what is painted:
			// the map itself changes once per stroke, after it is let go.
			editor.stroke(activeTool, strokeShape(samples, brushOptions()), editor.brush.corridorPx / ppm);
			drag = undefined;
			samples = [];
			pageSamples = [];
			return;
		}
		cancelStroke();
	}

	/** Selects what a finger tapped. */
	async function tap(at: Point): Promise<void> {
		await editor.clickAt(editor.underFinger(pageAt(at)));
		tapped = at;
	}

	/** Gives up the press under way, and any stroke or route it draws; whether there was one. */
	export function cancelStroke(): boolean {
		const pressed = drag !== undefined || editor.drawingRoute;
		if (drag?.kind === 'move') editor.cancelMoving();
		if (drag?.kind === 'piece') editor.pieces.letGo();
		if (drag?.kind === 'name') editor.stopPlacing();
		if (drag?.kind === 'hold') editor.cancelName();
		if (drag?.kind === 'peak') editor.peaks.cancelDrag();
		if (drag?.kind === 'bend') editor.bends.cancel();
		drag = undefined;
		samples = [];
		pageSamples = [];
		editor.cancelStroke();
		return pressed;
	}

	/**
	 * A double click renames what it is on: a name set on the map, a settlement's or a site's
	 * mark, and with Select whatever named thing lies uppermost there, though its name be too
	 * small to draw. Where the world can only be viewed there is nothing to rename, and it zooms in,
	 * as on other maps.
	 */
	function onDoubleClick(event: MouseEvent): void {
		if (!onMap(event)) return;
		if (!editor.canEdit) {
			const zoomedAlready = event.timeStamp - tappedTwiceMs <= DOUBLE_CLICK_MS;
			if (!activeTool.measures && !zoomedAlready) editor.zoomInAt(localPoint(event));
			return;
		}
		if (!(activeTool.points || activeTool.places || activeTool.stands)) return;
		const page = pageAt(localPoint(event));
		const named = editor.pieces.at(page) ?? (editor.labelAt(page) ?? editor.markAt(page))?.provenance[0];
		if (named) editor.rename(named);
		else if (activeTool.points) void editor.renameAt(page);
	}

	function onPointerLeave(): void {
		pointer = undefined;
		editor.world.room?.point(undefined);
		if (keyPointer) return;
		editor.pointAt(undefined);
		editor.peaks.aim(undefined);
		if (!drag) {
			editor.aimPoint(undefined);
			editor.pieces.aim(undefined);
			editor.aimRoute(undefined);
		}
	}

	/**
	 * Alt puts a settlement exactly where the pointer is, and leaves a route's end free of what
	 * the brush touches: pressed or let go while the pointer rests, it shows at once what a
	 * click or a stroke would now do.
	 */
	function onAltChange(event: KeyboardEvent): void {
		if (event.key !== 'Alt') return;
		const at = keyPointer ? pageAt(keyPointer) : cursor;
		if (!at) return;
		if (drag?.kind === 'move' || (activeTool.places && !drag)) editor.aimPoint(at, event.altKey);
		// Alt takes a name in hand off the places round its mark, to stand right where it is taken.
		if (drag?.kind === 'hold' && cursorClient) void editor.aimName(heldAt(cursorClient), event.altKey);
		if (drag?.kind === 'route' || (activeTool.draws && !drag)) editor.aimRoute(at, event.altKey);
	}

	/**
	 * Moves the keyboard's pointer. At the canvas's edge the map moves under it instead, so the
	 * pointer reaches every part of the world.
	 */
	function moveKeyPointer(dxPx: number, dyPx: number): void {
		const { widthPx, heightPx } = editor.viewport;
		const from = keyPointer ?? clearMiddle(editor.viewport);
		const wanted = { x: from.x + dxPx, y: from.y + dyPx };
		const kept = {
			x: Math.min(widthPx, Math.max(0, wanted.x)),
			y: Math.min(heightPx, Math.max(0, wanted.y)),
		};
		if (kept.x !== wanted.x || kept.y !== wanted.y) {
			editor.view = panBy(editor.view, kept.x - wanted.x, kept.y - wanted.y, editor.bounds, editor.viewport);
		}
		keyPointer = kept;
		// The keyboard's pointer takes the end of a line being measured along with it.
		if (editor.pieces.carriedId !== undefined) editor.pieces.carry(pageAt(kept));
		else if (activeTool.measures) editor.moveMeasure(pageAt(kept), false);
		else if (activeTool.peaks) editor.peaks.aim(pageAt(kept));
		else if (activeTool.places) editor.aimPoint(pageAt(kept));
		else if (activeTool.stands) editor.pieces.aim(pageAt(kept));
		else if (!activeTool.draws) editor.pointAt(pageAt(kept));
		// The keyboard's pointer is the brush: it takes a route being drawn along with it.
		else if (editor.drawingRoute) editor.extendRoute([pageAt(kept)]);
		else editor.aimRoute(pageAt(kept));
	}

	/** Picks up the selected piece, unless the keyboard's pointer is elsewhere on the map. Says whether it did. */
	function pickedUp(): boolean {
		const { selectedId } = editor;
		if (selectedId === undefined || activeTool.peaks) return false;
		if (keyPointer && editor.pieces.at(pageAt(keyPointer)) !== selectedId) return false;
		return editor.pickUpPiece(selectedId);
	}

	/** Where the foot of the piece in hand is on the canvas: the keyboard's pointer carries it by there. */
	function footPointer(): Point | undefined {
		const foot = editor.pieces.footAt(editor.pieces.carriedId ?? '');
		return foot && worldToScreen(foot, editor.view, editor.bounds, editor.viewport);
	}

	/** Pointing by keyboard: the arrows move a pointer, Enter clicks where it is. */
	function onKeyDown(event: KeyboardEvent): void {
		if (!onMap(event)) return;
		editor.mapTouched();
		if (!toolTakesKeys(activeTool) || event.ctrlKey || event.metaKey) return;
		// Alt goes with Enter alone: it puts a settlement exactly where the pointer is.
		if (event.altKey && event.key !== 'Enter') return;
		// Over the map, open Details have the two arrows that go through them.
		if (editor.readsDetails && [SHORTCUTS.detailsPrevious, SHORTCUTS.detailsNext].some((key) => key === event.key)) return;
		const move = KEY_MOVES[event.key];
		if (move || event.key === 'Enter') byKeys = true;
		if (move) {
			event.preventDefault();
			const step = event.shiftKey ? KEY_POINTER_LEAP_PX : KEY_POINTER_STEP_PX;
			moveKeyPointer(move[0] * step, move[1] * step);
		} else if (activeTool.measures) {
			if (event.key !== 'Enter' || !keyPointer) return;
			event.preventDefault();
			editor.keyMeasure(pageAt(keyPointer));
		} else if (event.key === 'Enter') {
			event.preventDefault();
			// Enter on the selected piece picks it up, and Enter again puts it down where the arrows took it.
			if (editor.pieces.carriedId !== undefined) editor.pieces.putDown();
			else if (pickedUp()) keyPointer = footPointer() ?? keyPointer;
			else if (keyPointer && activeTool.peaks) void editor.peaks.click(pageAt(keyPointer));
			else if (keyPointer && activeTool.places) void editor.putPointAt(pageAt(keyPointer), event.altKey);
			else if (keyPointer && activeTool.stands) editor.putPieceAt(pageAt(keyPointer));
			else if (keyPointer && activeTool.draws) editor.keyRoute(pageAt(keyPointer), event.altKey);
			else if (keyPointer) void editor.clickAt(pageAt(keyPointer));
			else editor.rename();
		} else if (event.key === 'F2') {
			event.preventDefault();
			editor.rename();
		} else if (event.key === 'Delete' || event.key === 'Backspace') {
			event.preventDefault();
			editor.removeSelected();
		}
	}

	/** Whether the keyboard is being given to the map (`focus`), rather than brought to it by the Tab key. */
	let given = false;

	/**
	 * Gives the map the keyboard, where a tool points at it: the arrow keys then start from the middle of
	 * the canvas. The ring that shows it waits for the first of them.
	 */
	export function focus(): void {
		given = true;
		host.focus();
		given = false;
	}

	/** The Tab key brought the keyboard here. Focus given back by a name's field is not the keyboard arriving. */
	function onFocusIn(event: FocusEvent): void {
		if (event.target !== host || given) return;
		if (event.relatedTarget instanceof Node && host.contains(event.relatedTarget)) return;
		byKeys = host.matches(':focus-visible');
	}

	function onFocusOut(event: FocusEvent): void {
		if (event.relatedTarget instanceof Node && host.contains(event.relatedTarget)) return;
		byKeys = false;
		if (keyPointer) {
			editor.pointAt(undefined);
			editor.peaks.aim(undefined);
			editor.aimPoint(undefined);
			editor.pieces.aim(undefined);
			// A piece the keyboard carries goes back where it stood.
			if (!drag) editor.pieces.letGo();
			editor.aimRoute(undefined);
			// A route drawn by the keyboard's pointer goes with it; a line it measures ends where it is.
			if (!drag && editor.drawingRoute) editor.cancelStroke();
			if (!drag) editor.endMeasure();
		}
		keyPointer = undefined;
	}

	function onWheel(event: WheelEvent): void {
		const step = wheel.turn(event, editor.inputDevice);
		const asked = step.kind === 'zoom' && step.asked;
		if (!wheelZooms && !asked) return;
		event.preventDefault();
		if (step.kind === 'zoom') editor.zoomBy(step.factor, localPoint(event));
		else editor.view = panBy(editor.view, step.byPx.x, step.byPx.y, editor.bounds, editor.viewport);
	}

	function onGesture(event: Event): void {
		event.preventDefault();
		const gesture = event as Event & GestureInput;
		editor.zoomBy(trackpadPinch.factor(gesture), localPoint(gesture));
	}

	/** Follows the Ctrl key. A page that loses the keyboard is not told that it was let go. */
	function onCtrlChange(event: KeyboardEvent | FocusEvent): void {
		if (event.type === 'blur') wheel.ctrlDown = false;
		else if ('key' in event && event.key === 'Control') wheel.ctrlDown = event.type === 'keydown';
	}

	/** The world's open sea in a scheme, as the style's palette names it: the world's own style until a scene has one. */
	function seaHex(colorScheme: ColorScheme): string {
		const { palette, terrain } = editor.scene ? editor.sceneStyle : editor.style;
		return palette[colorScheme][terrain.water.deep];
	}

	/** Open water fills the canvas; the surface is drawn over it. */
	function seaColor(colorScheme: ColorScheme): number {
		return Number.parseInt(seaHex(colorScheme).slice(1), 16);
	}

	/**
	 * What stands under the map: the world's open sea, so the page's own color never shows before the
	 * map does (PLAN D124).
	 */
	const seaUnderMap = $derived(seaHex(scheme));

	function refreshTokens(): void {
		requestAnimationFrame(() => {
			tokens = readCanvasTokens();
		});
	}

	/** An outline as the renderer draws it: its halo, then its line over that. */
	function outlineOf(
		{ rings, chosen, resting }: Editor['outlines'][number],
		colors: CanvasTokens,
	): Outline[] {
		if (rings.length === 0) return [];
		const { widthPx, alpha } = chosen ? OUTLINE.chosen : OUTLINE.pointed;
		return [
			{
				rings,
				lines: [],
				color: toHex(colors['surface-sunken']),
				alpha: alpha * OUTLINE.haloAlpha,
				widthPx: widthPx + OUTLINE.haloPx,
			},
			{ rings, lines: [], color: toHex(resting ? colors.fg : colors.selection), alpha, widthPx },
		];
	}

	/** The band along a line of the map, such as a road, that is selected or pointed at. */
	function bandOf(
		{ lines, lineWidthM = 0, chosen }: Editor['outlines'][number],
		colors: CanvasTokens,
	): Band[] {
		if (lines.length === 0) return [];
		const pastPx = chosen ? BAND.chosenPx : BAND.pointedPx;
		return [{ lines, color: toHex(colors.selection), widthPx: lineWidthM * ppm + 2 * pastPx }];
	}

	/** Tells the editor how large the canvas is, and how much of it an open panel covers. */
	function measure(): void {
		const { left, top, right, bottom } = host.getBoundingClientRect();
		const coveredPx = editor.dock ? right - editor.dock.getBoundingClientRect().left : 0;
		editor.resize({
			widthPx: right - left,
			heightPx: bottom - top,
			...(coveredPx > 0 ? { coveredPx } : {}),
		});
	}

	$effect(() => {
		editor.dock;
		untrack(measure);
	});

	onMount(() => {
		let disposed = false;
		const observer = new ResizeObserver(measure);
		observer.observe(host);
		host.addEventListener('wheel', onWheel, { passive: false });
		const gestures = pinchesByGesture() ? GESTURES : [];
		for (const type of gestures) host.addEventListener(type, onGesture, { passive: false });
		window.addEventListener('keydown', onAltChange);
		window.addEventListener('keyup', onAltChange);
		window.addEventListener('keydown', onCtrlChange);
		window.addEventListener('keyup', onCtrlChange);
		window.addEventListener('blur', onCtrlChange);
		const initial = readCanvasTokens();
		tokens = initial;
		MapRenderer.create(host, seaColor(scheme)).then(
			(created) => {
				if (disposed) created.destroy();
				else renderer = created;
			},
			(error: unknown) => {
				console.error('The map renderer could not start', error);
				tellFailure(error, 'starting the renderer');
				if (disposed) return;
				cannotDraw = true;
				onundrawable?.();
			},
		);
		return () => {
			disposed = true;
			observer.disconnect();
			host.removeEventListener('wheel', onWheel);
			for (const type of gestures) host.removeEventListener(type, onGesture);
			window.removeEventListener('keydown', onAltChange);
			window.removeEventListener('keyup', onAltChange);
			window.removeEventListener('keydown', onCtrlChange);
			window.removeEventListener('keyup', onCtrlChange);
			window.removeEventListener('blur', onCtrlChange);
			renderer?.destroy();
		};
	});

	$effect(() => {
		const drawing = renderer;
		editor.longestFlightMs = () => durationMs('--duration-flight');
		editor.takePicture = drawing && ((part, widthPx) => drawing.picture(part, widthPx));
	});

	$effect(() => {
		scheme;
		refreshTokens();
	});

	$effect(() => {
		renderer?.setPixelRatio(devicePixelRatio.current ?? 1);
	});

	$effect(() => {
		renderer?.setBackground(seaColor(scheme));
	});

	/** The scene that the names drawn last are of. */
	let namedScene: Scene | undefined;
	$effect(() => {
		const { names, scene } = editor;
		// Names that zooming brings or takes away fade, as the overview does. Those of an edit, and those
		// the map opens with, are there at once.
		const fades = scene === namedScene && untrack(() => opened);
		// Before the scene is, so a new map is drawn once, with its own names.
		renderer?.setNames(names, fades ? durationMs('--duration-base') : 0);
		namedScene = scene;
	});

	$effect(() => {
		if (editor.scene) renderer?.setScene(editor.scene, editor.sceneStyle.palette[scheme]);
	});

	$effect(() => {
		const { typeface } = editor;
		const held = editor.faces;
		if (held && FACE_STYLES.every((style) => held.has(faceIdOf(typeface, style)))) {
			// An editor that is kept, as the landing page's is, has read them for a canvas before this one.
			settled.faces = true;
			return;
		}
		// Asked for again with each map until read: a read that failed is tried once more.
		editor.scene;
		let gone = false;
		faces(typeface).then(
			(read) => {
				// Every typeface read so far: a map set in the one before is drawn until the next comes.
				if (gone) return;
				editor.faces = new Map([...(editor.faces ?? []), ...read]);
				settled.faces = true;
			},
			(error: unknown) => {
				console.error('The faces names are set in could not be read', error);
				settled.faces = true;
			},
		);
		return () => {
			gone = true;
		};
	});

	$effect(() => {
		if (editor.faces) renderer?.setFaces(editor.faces);
	});

	// The pieces' pictures are read once a world has a piece, or one is about to be put down.
	const showsPieces = $derived(editor.pieceRecords.length > 0 || editor.pieces.held.length > 0);
	let art = $state.raw<PieceArtSet>();
	$effect(() => {
		if (!showsPieces || art) return;
		pieceArt().then(
			(read) => {
				art = read;
				settled.pieces = true;
			},
			(error: unknown) => {
				console.error('The pieces could not be read', error);
				settled.pieces = true;
			},
		);
	});

	$effect(() => {
		if (art) renderer?.setPieceArt(art);
	});

	/** Whether the view shows a flag that bears a symbol. Each flag reads the symbols for itself. */
	const showsSymbols = $derived(
		overviewShown && editor.overviewFlags.some(({ look }) => look.flag.symbol !== undefined),
	);
	$effect(() => {
		if (!showsSymbols || settled.symbols) return;
		const done = () => {
			settled.symbols = true;
		};
		symbolArt().then(done, done);
	});

	$effect(() => {
		renderer?.setHeldPieces(editor.pieces.held);
	});

	$effect(() => {
		editor.pieces.inHand;
		untrack(() => editor.pieces.raise());
	});

	$effect(() => {
		renderer?.setHiddenLabels(editor.hiddenLabels);
	});

	$effect(() => {
		if (!tokens) return;
		renderer?.setChosenLabels(editor.chosenLabels, toCss(tokens.selection), toCss(tokens['surface-sunken']));
	});

	$effect(() => {
		// A name in hand is drawn where it would stand; one the map has no room for, faded there.
		const held = editor.previewLabels;
		if (held.length > 0) renderer?.setPreviewLabels(held);
		else renderer?.setPreviewLabels(editor.crowdedLabels, GHOST_NAME_ALPHA);
	});

	$effect(() => {
		editor.viewport;
		renderer?.setView({ centerX: editor.view.centerX, centerY: editor.view.centerY, pixelsPerMeter: ppm });
	});

	$effect(() => {
		// The map moved under a pointer that did not, and may have brought it over another thing.
		editor.view;
		const timer = setTimeout(() => {
			if (pointer && pointerOnMap && !drag && !keyPointer) aim(pageAt(pointer), pointerWithAlt);
		}, POINTED_AGAIN_MS);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		// The map appears with the names it opens with; after that, one set fades into the other.
		const fades = untrack(() => opened);
		overview.set(overviewShown ? 1 : 0, { duration: fades ? durationMs('--duration-base') : 0 });
	});

	$effect(() => {
		renderer?.setOverview(overview.current);
	});

	$effect(() => {
		// A tool that does not point says nothing of what the pointer is over, and one that puts
		// or draws nothing on the map shows nothing about to be put or joined.
		if (!toolTakesKeys(activeTool)) keyPointer = undefined;
		if (!activeTool.points) editor.pointAt(undefined);
		if (!activeTool.places) editor.aimPoint(undefined);
		if (!activeTool.stands) editor.pieces.aim(undefined);
		if (!activeTool.draws) editor.aimRoute(undefined);
	});

	// These ask the engine, which takes its time: again only when what each names has changed, and
	// not for whatever else the asking happens to read.
	$effect(() => {
		// The outline of what is selected follows it, the map under it and the magnification.
		editor.selectedId;
		editor.places;
		editor.outlineStepM;
		untrack(() => void editor.outlineSelected());
	});

	$effect(() => {
		// So does where the selected area's name would stand by itself.
		editor.selectedId;
		editor.places;
		untrack(() => void editor.findRoomiest());
	});

	$effect(() => {
		// And where the bar's name would stand put by hand, while the map has no room for it.
		editor.barName;
		editor.crowdedOut;
		editor.places;
		untrack(() => void editor.findCrowded());
	});

	$effect(() => {
		// Every zone's outline follows the map and the magnification, while zones are painted.
		editor.paintsZones;
		editor.places;
		editor.outlineStepM;
		untrack(() => void editor.outlineZones());
	});

	$effect(() => {
		if (!renderer || !tokens) return;
		renderer.setGrid(
			editor.gridShown
				? {
						levels: editor.gridLevels.map((level) => ({
							spacingM: level.meters,
							alpha: level.strength * GRID_LINE_ALPHA,
						})),
						extent: editor.bounds,
						color: toHex(tokens.grid),
						widthPx: GRID_LINE_WIDTH_PX,
					}
				: undefined,
		);
	});

	$effect(() => {
		if (!renderer || !tokens) return;
		// Drawn again as the map is zoomed, so that its lines keep their width on screen.
		ppm;
		const colors = tokens;
		const lit = [...(editor.showsSelected ? editor.outlines : []), ...editor.peaks.outlines];
		renderer.setOverlay(
			{
				outlines: lit.flatMap((outline) => outlineOf(outline, colors)),
				bands: lit.flatMap((outline) => bandOf(outline, colors)),
				trail: editor.trailRings,
				measure: editor.tool === 'measure' ? editor.measurement : undefined,
				// A ring shows only round a mark that will stand on the river or the shore it is near.
				marks: editor.ghostMarks.map(({ x, y, shapes, snapped }) => ({
					x,
					y,
					shapes,
					...(snapped ? { snapRadiusM: markReachM({ shapes }) + SNAP_RING_GAP_PX / ppm } : {}),
				})),
				// A ring shows round what a route's end would hold on to: a settlement, a point of a road.
				snaps: editor.routeSnaps,
			},
			{
				trailColor: toHex(tokens.fg),
				trailAlpha: TRAIL_ALPHA,
				bandAlpha: BAND.alpha,
				measureColor: toHex(tokens.fg),
				measureWidthPx: MEASURE_WIDTH_PX,
				measureTickPx: MEASURE_TICK_PX,
				markAlpha: GHOST_MARK_ALPHA,
				snapColor: toHex(tokens['snap-target']),
				snapWidthPx: SNAP_RING_WIDTH_PX,
			},
		);
	});

	/** Whether everything the map opens with is there to be drawn. */
	const complete = $derived(
		hasScene && settled.faces && (settled.pieces || !showsPieces) && (settled.symbols || !showsSymbols),
	);
	$effect(() => {
		if (opened || !renderer || !complete) return;
		let gone = false;
		void renderer.nextDrawing().then(() => {
			if (gone) return;
			opened = true;
			onopened?.();
		});
		return () => {
			gone = true;
		};
	});
</script>

<!--
	The canvas takes the keyboard so that pointing at the map needs no mouse: it is an
	application region that handles its own keys, which the linters take for a plain block
	(Svelte's here, Biome's in `biome.json`). It takes it only while a tool aims at a point of
	the map: with a brush in hand the keyboard does nothing here, and a ring round the whole
	map would say otherwise.
-->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	bind:this={host}
	class={[
		'absolute inset-0 isolate touch-none select-none',
		byKeys ? KEYBOARD_RING : 'outline-none',
		!opened && '[&>canvas]:invisible',
	]}
	style:cursor={cursorStyle}
	style:background-color={seaUnderMap}
	role="application"
	tabindex={toolTakesKeys(activeTool) ? 0 : undefined}
	aria-label="Map canvas"
	aria-describedby={KEYS_HINT_ID}
	data-op-count={editor.strokeCount}
	data-revision={editor.revision}
	data-scene-revision={editor.sceneRevision}
	data-style={editor.sceneStyle.id}
	data-stage={editor.stage}
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={(event) => {
		pinch.up(event.pointerId);
		cancelStroke();
	}}
	onpointerleave={onPointerLeave}
	ondblclick={onDoubleClick}
	onkeydown={onKeyDown}
	onfocusin={onFocusIn}
	onfocusout={onFocusOut}
>
	<p id={KEYS_HINT_ID} class="sr-only">
		{#if activeTool.peaks}
			The arrow keys move a pointer over the map, and Enter selects the peak under it. Delete takes the selected peak
			off the map.
		{:else if activeTool.places}
			The arrow keys move a pointer over the map, and Enter puts what is chosen there, on the river or the shore
			beside it; {keyName('Alt')} with Enter puts it exactly there. F2 renames the selected name and Delete removes it.
		{:else if activeTool.stands}
			The arrow keys move a pointer over the map, and Enter places a piece there. On a selected piece, Enter picks it
			up, the arrow keys carry it, and Enter puts it down. F2 renames it and Delete removes it.
		{:else if activeTool.draws}
			{@const noun = toolNoun(activeTool, editor.content)}
			The arrow keys move a pointer over the map. Enter begins a {noun} where the pointer is, the arrow keys take it
			along, and Enter again ends it there: it finds its way between, within the brush’s width, and joins a
			settlement or another {noun} it begins or ends on. {keyName('Alt')} with Enter leaves that end free.
		{:else if activeTool.measures}
			Use the arrow keys to move the pointer. Press Enter to start measuring and Enter again to finish.
		{:else if editor.canEdit}
			With the Select tool, the arrow keys move a pointer over the map and Enter names or selects what is under it. F2
			renames the selected name and Delete removes what is selected.
		{:else}
			With the Select tool, the arrow keys move a pointer over the map and Enter selects what is named under it.
		{/if}
	</p>
	{#if drag?.kind === 'name' && draggedName}
		<!-- The name being taken along, at the pointer, until it is let go where it is to point. -->
		<div
			class="{FROSTED} text-fg border-selection ring-selection/40 pointer-events-none absolute top-0 left-0 z-10 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap shadow-float ring-2"
			style:transform="translate(calc({drag.last.x}px - 50%), calc({drag.last.y}px - 50%))"
			aria-hidden="true"
			data-slot="name-drag"
		>
			{draggedName}
		</div>
	{/if}
	<div class={['contents', !opened && 'invisible']}>
		<OverviewFlags {editor} share={overview.current} />
	</div>
	{#if brushRing}
		<!-- An element over the canvas, so that moving a brush does not draw the map again. -->
		<div class="pointer-events-none absolute inset-0 overflow-hidden">
			<svg
				aria-hidden="true"
				class="text-fg absolute top-0 left-0 size-px overflow-visible will-change-transform"
				style:transform="translate({brushRing.x}px, {brushRing.y}px)"
				data-slot="brush-ring"
			>
				<circle r={brushRing.radiusPx} fill="none" stroke="currentColor" stroke-width={CURSOR_WIDTH_PX} />
			</svg>
		</div>
	{/if}
	<PointCue {editor} details={!embedded} />
	{#if !embedded}<TappedThing {editor} at={tapped} />{/if}
	{#if keyPointer}
		<div
			class="border-focus-ring outline-surface pointer-events-none absolute z-10 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 outline-2"
			style:left="{keyPointer.x}px"
			style:top="{keyPointer.y}px"
			aria-hidden="true"
			data-slot="key-pointer"
		></div>
	{/if}
	{#if cannotDraw}
		<div class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6">
			<CannotDraw worldKept={!embedded} />
		</div>
	{/if}
	<NameField {editor} {takenPx} />
	{#if !embedded}<EdgeHandles {editor} />{/if}
	<ReachHandle {editor} />
	<BendHandles {editor} />
	<NameBar {editor} />
	<RouteBar {editor} />
	<PeakSizeHandle {editor} />
	<PeakBar {editor} />
</div>
