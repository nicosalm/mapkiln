<script lang="ts">
	import { type StrokeSample, strokeShape } from '@map/engine';
	import { MapRenderer, type Outline } from '@map/render-pixi';
	import { mode } from 'mode-watcher';
	import { onMount } from 'svelte';
	import { type CanvasTokens, readCanvasTokens, toHex } from '../theme/canvas-tokens';
	import {
		CLICK_SLOP_PX,
		GRID_LINE_ALPHA,
		GRID_LINE_WIDTH_PX,
		KEY_POINTER_LEAP_PX,
		KEY_POINTER_STEP_PX,
		MOUSE_PRESSURE,
		MOUSE_WHEEL_MIN_DELTA,
		WHEEL_ZOOM_SENSITIVITY,
	} from './config';
	import type { Editor } from './editor.svelte';
	import NameField from './name-field.svelte';
	import NameTags from './name-tags.svelte';
	import PointCue from './point-cue.svelte';
	import { stagePoints, toolById } from './tools';
	import { type Point, panBy, screenToWorld } from './view';

	let { editor, spaceHeld }: { editor: Editor; spaceHeld: boolean } = $props();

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
	 * pointed at is drawn finer and fainter.
	 */
	const OUTLINE = {
		chosen: { widthPx: 2, alpha: 1 },
		pointed: { widthPx: 1.25, alpha: 0.8 },
		haloPx: 2,
		haloAlpha: 0.7,
	} as const;
	/** The ways the arrow keys move the keyboard's pointer. */
	const KEY_MOVES: Record<string, readonly [number, number]> = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1],
	};
	const KEYS_HINT_ID = 'map-canvas-keys';

	let host: HTMLDivElement;
	let renderer = $state.raw<MapRenderer>();
	let tokens = $state.raw<CanvasTokens>();
	let cursor = $state.raw<Point>();
	/**
	 * The keyboard's pointer, in canvas pixels: shown once an arrow key moves it, gone when the
	 * mouse moves or the canvas loses the keyboard.
	 */
	let keyPointer = $state.raw<Point>();
	let drag = $state.raw<{
		kind: 'paint' | 'pan' | 'measure' | 'point';
		pointerId: number;
		last: Point;
		from: Point;
	}>();
	/** The stroke on the ground (what it paints) and on the page (where it is drawn). */
	let samples: StrokeSample[] = [];
	let pageSamples: StrokeSample[] = [];
	let pressureSensitive = false;

	const scheme = $derived(mode.current ?? 'light');
	const activeTool = $derived(spaceHeld ? toolById('pan') : toolById(editor.tool));
	const ppm = $derived(editor.pixelsPerMeter);
	const insideWorld = $derived(cursor === undefined || editor.canPaintAt(cursor));
	/** Whether a click now would do something: there is a thing to name, select or place a name on. */
	const pointsAtSomething = $derived((editor.pointed?.found.length ?? 0) > 0);
	const cursorStyle = $derived.by(() => {
		if (drag?.kind === 'pan') return 'grabbing';
		if (activeTool.paints) return insideWorld ? 'none' : 'not-allowed';
		if (activeTool.measures) return 'crosshair';
		if (!activeTool.points) return 'grab';
		if (pointsAtSomething) return 'pointer';
		return editor.placingId ? 'not-allowed' : 'default';
	});

	function localPoint(event: PointerEvent | WheelEvent): Point {
		const rect = host.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	function pageAt(screen: Point): Point {
		return screenToWorld(screen, editor.view, editor.bounds, editor.viewport);
	}

	function worldPoint(event: PointerEvent): Point {
		return pageAt(localPoint(event));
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

	function onPointerDown(event: PointerEvent): void {
		if (!onMap(event)) return;
		const primary = event.button === PRIMARY_BUTTON;
		const measuring = primary && Boolean(activeTool.measures);
		const pointing = primary && Boolean(activeTool.points);
		const panning =
			event.button === MIDDLE_BUTTON ||
			(primary && !activeTool.paints && !activeTool.measures && !activeTool.points);
		const painting = primary && Boolean(activeTool.paints) && editor.canPaintAt(worldPoint(event));
		if (!panning && !painting && !measuring && !pointing) return;
		host.setPointerCapture(event.pointerId);
		const at = localPoint(event);
		drag = {
			kind: painting ? 'paint' : measuring ? 'measure' : pointing ? 'point' : 'pan',
			pointerId: event.pointerId,
			last: at,
			from: at,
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

	function onPointerMove(event: PointerEvent): void {
		cursor = worldPoint(event);
		keyPointer = undefined;
		if (!drag || drag.pointerId !== event.pointerId) {
			if (activeTool.points) editor.pointAt(onMap(event) ? cursor : undefined);
			return;
		}
		const now = localPoint(event);
		// A press that travels is no click: with nothing to drag, it moves the map.
		if (
			drag.kind === 'point' &&
			Math.hypot(now.x - drag.from.x, now.y - drag.from.y) > CLICK_SLOP_PX
		) {
			drag = { ...drag, kind: 'pan' };
			editor.pointAt(undefined);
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
		addSamples(event);
		editor.trail.draw(strokeShape(pageSamples, brushOptions()));
	}

	function onPointerUp(event: PointerEvent): void {
		if (!drag || drag.pointerId !== event.pointerId) return;
		if (drag.kind === 'measure') {
			editor.endMeasure();
			drag = undefined;
			return;
		}
		if (drag.kind === 'point') {
			drag = undefined;
			void editor.clickAt(worldPoint(event));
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

	export function cancelStroke(): void {
		drag = undefined;
		samples = [];
		pageSamples = [];
		editor.cancelStroke();
	}

	function onPointerLeave(): void {
		cursor = undefined;
		if (!keyPointer) editor.pointAt(undefined);
	}

	/**
	 * Moves the keyboard's pointer. At the canvas's edge the map moves under it instead, so the
	 * pointer reaches every part of the world.
	 */
	function moveKeyPointer(dxPx: number, dyPx: number): void {
		const { widthPx, heightPx } = editor.viewport;
		const from = keyPointer ?? { x: widthPx / 2, y: heightPx / 2 };
		const wanted = { x: from.x + dxPx, y: from.y + dyPx };
		const kept = {
			x: Math.min(widthPx, Math.max(0, wanted.x)),
			y: Math.min(heightPx, Math.max(0, wanted.y)),
		};
		if (kept.x !== wanted.x || kept.y !== wanted.y) {
			editor.view = panBy(editor.view, kept.x - wanted.x, kept.y - wanted.y, editor.bounds, editor.viewport);
		}
		keyPointer = kept;
		editor.pointAt(pageAt(kept));
	}

	/** Pointing by keyboard: the arrows move a pointer, Enter clicks where it is. */
	function onKeyDown(event: KeyboardEvent): void {
		const onTag = event.target instanceof Element && event.target.closest('[data-name-tag]');
		if (!onMap(event) && !onTag) return;
		if (!activeTool.points || event.altKey || event.ctrlKey || event.metaKey) return;
		const move = KEY_MOVES[event.key];
		if (move) {
			event.preventDefault();
			const step = event.shiftKey ? KEY_POINTER_LEAP_PX : KEY_POINTER_STEP_PX;
			moveKeyPointer(move[0] * step, move[1] * step);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			if (keyPointer) void editor.clickAt(pageAt(keyPointer));
			else editor.rename();
		} else if (event.key === 'F2') {
			event.preventDefault();
			editor.rename();
		} else if (event.key === 'Delete' || event.key === 'Backspace') {
			event.preventDefault();
			editor.removeName();
		}
	}

	function onFocusOut(event: FocusEvent): void {
		if (event.relatedTarget instanceof Node && host.contains(event.relatedTarget)) return;
		if (keyPointer) editor.pointAt(undefined);
		keyPointer = undefined;
	}

	function onWheel(event: WheelEvent): void {
		event.preventDefault();
		const isMouseWheel =
			event.deltaX === 0 && Number.isInteger(event.deltaY) && Math.abs(event.deltaY) >= MOUSE_WHEEL_MIN_DELTA;
		if (event.ctrlKey || event.metaKey || isMouseWheel) {
			editor.zoomBy(Math.exp(-event.deltaY * WHEEL_ZOOM_SENSITIVITY), localPoint(event));
		} else {
			editor.view = panBy(editor.view, -event.deltaX, -event.deltaY, editor.bounds, editor.viewport);
		}
	}

	/** Open water fills the canvas; the surface is drawn over it. */
	function seaColor(colorScheme: 'light' | 'dark'): number {
		const { palette, terrain } = editor.sceneStyle;
		return Number.parseInt(palette[colorScheme][terrain.water.deep].slice(1), 16);
	}

	function refreshTokens(): void {
		requestAnimationFrame(() => {
			tokens = readCanvasTokens();
		});
	}

	/** An outline as the renderer draws it: its halo, then its line over that. */
	function outlineOf(
		{ rings, lines, chosen }: Editor['outlines'][number],
		colors: CanvasTokens,
	): Outline[] {
		const { widthPx, alpha } = chosen ? OUTLINE.chosen : OUTLINE.pointed;
		return [
			{
				rings,
				lines,
				color: toHex(colors['surface-sunken']),
				alpha: alpha * OUTLINE.haloAlpha,
				widthPx: widthPx + OUTLINE.haloPx,
			},
			{ rings, lines, color: toHex(chosen ? colors.selection : colors.fg), alpha, widthPx },
		];
	}

	onMount(() => {
		let disposed = false;
		const observer = new ResizeObserver(([entry]) => {
			if (entry) editor.viewport = { widthPx: entry.contentRect.width, heightPx: entry.contentRect.height };
		});
		observer.observe(host);
		host.addEventListener('wheel', onWheel, { passive: false });
		const initial = readCanvasTokens();
		tokens = initial;
		MapRenderer.create(host, seaColor(scheme)).then((created) => {
			if (disposed) created.destroy();
			else renderer = created;
		});
		return () => {
			disposed = true;
			observer.disconnect();
			host.removeEventListener('wheel', onWheel);
			renderer?.destroy();
		};
	});

	$effect(() => {
		scheme;
		refreshTokens();
	});

	$effect(() => {
		renderer?.setBackground(seaColor(scheme));
	});

	$effect(() => {
		if (editor.scene) renderer?.setScene(editor.scene, editor.sceneStyle.palette[scheme]);
	});

	$effect(() => {
		editor.viewport;
		renderer?.setView({ centerX: editor.view.centerX, centerY: editor.view.centerY, pixelsPerMeter: ppm });
	});

	$effect(() => {
		// A tool that does not point says nothing of what the pointer is over.
		if (!activeTool.points) {
			keyPointer = undefined;
			editor.pointAt(undefined);
		}
	});

	$effect(() => {
		// The outline of what is selected follows it, the map under it and the magnification.
		editor.selectedId;
		editor.places;
		editor.outlineStepM;
		void editor.outlineSelected();
	});

	$effect(() => {
		// Every zone's outline follows the map and the magnification, while zones are painted.
		editor.paintsZones;
		editor.places;
		editor.outlineStepM;
		void editor.outlineZones();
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
						lineWidthPx: GRID_LINE_WIDTH_PX,
					}
				: undefined,
		);
	});

	$effect(() => {
		if (!renderer || !tokens) return;
		const colors = tokens;
		renderer.setOverlay(
			{
				outlines: stagePoints(editor.stage)
					? editor.outlines.flatMap((outline) => outlineOf(outline, colors))
					: [],
				cursor:
					activeTool.paints && cursor && insideWorld
						? { ...cursor, radiusM: editor.brush.paintPx / 2 / ppm }
						: undefined,
				trail: editor.trailRings,
				measure: editor.tool === 'measure' ? editor.measurement : undefined,
			},
			{
				cursorColor: toHex(tokens.fg),
				trailColor: toHex(tokens.fg),
				trailAlpha: TRAIL_ALPHA,
				cursorWidthPx: CURSOR_WIDTH_PX,
				measureColor: toHex(tokens.fg),
				measureWidthPx: MEASURE_WIDTH_PX,
				measureTickPx: MEASURE_TICK_PX,
			},
		);
	});
</script>

<!--
	The canvas takes the keyboard so that pointing at the map needs no mouse: it is an
	application region that handles its own keys, which the linters take for a plain block
	(Svelte's here, Biome's in `biome.json`). It takes it only while a tool points: with a
	brush in hand the keyboard does nothing here, and a ring round the whole map would say
	otherwise.
-->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	bind:this={host}
	class="focus-visible:outline-focus-ring absolute inset-0 isolate touch-none outline-offset-[-2px] select-none focus-visible:outline-2"
	style:cursor={cursorStyle}
	role="application"
	tabindex={activeTool.points ? 0 : undefined}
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
	onpointercancel={cancelStroke}
	onpointerleave={onPointerLeave}
	onkeydown={onKeyDown}
	onfocusout={onFocusOut}
>
	<p id={KEYS_HINT_ID} class="sr-only">
		{#if editor.canEdit}
			With the Select tool, the arrow keys move a pointer over the map and Enter names or selects what is under it. F2
			renames the selected name and Delete removes it.
		{:else}
			With the Select tool, the arrow keys move a pointer over the map and Enter selects what is named under it.
		{/if}
	</p>
	<NameTags {editor} />
	<PointCue {editor} />
	{#if keyPointer}
		<div
			class="border-focus-ring outline-surface pointer-events-none absolute z-10 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 outline-2"
			style:left="{keyPointer.x}px"
			style:top="{keyPointer.y}px"
			aria-hidden="true"
			data-slot="key-pointer"
		></div>
	{/if}
	<NameField {editor} />
</div>
