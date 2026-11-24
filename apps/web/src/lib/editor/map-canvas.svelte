<script lang="ts">
	import { type StrokeSample, strokeShape } from '@map/engine';
	import { MapRenderer } from '@map/render-pixi';
	import { mode } from 'mode-watcher';
	import { onMount } from 'svelte';
	import { type CanvasTokens, readCanvasTokens, toHex } from '../theme/canvas-tokens';
	import {
		GRID_LINE_ALPHA,
		GRID_LINE_WIDTH_PX,
		MOUSE_PRESSURE,
		MOUSE_WHEEL_MIN_DELTA,
		WHEEL_ZOOM_SENSITIVITY,
	} from './config';
	import type { Editor } from './editor.svelte';
	import { toolById } from './tools';
	import { StrokeTrail } from './trail.svelte';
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

	let host: HTMLDivElement;
	let renderer = $state.raw<MapRenderer>();
	let tokens = $state.raw<CanvasTokens>();
	let cursor = $state.raw<Point>();
	/**
	 * What strokes paint, drawn where the brush went: the band, and its inside once the outline
	 * closes. The map itself changes once per stroke, after it is released.
	 */
	const trail = new StrokeTrail();
	let drag = $state.raw<{ kind: 'paint' | 'pan' | 'measure'; pointerId: number; last: Point }>();
	/** The stroke on the ground (what it paints) and on the page (where it is drawn). */
	let samples: StrokeSample[] = [];
	let pageSamples: StrokeSample[] = [];
	let pressureSensitive = false;

	const scheme = $derived(mode.current ?? 'light');
	const activeTool = $derived(spaceHeld ? toolById('pan') : toolById(editor.tool));
	const ppm = $derived(editor.pixelsPerMeter);
	const insideWorld = $derived(cursor === undefined || editor.canPaintAt(cursor));
	const cursorStyle = $derived(
		activeTool.paints
			? insideWorld
				? 'none'
				: 'not-allowed'
			: activeTool.measures
				? 'crosshair'
				: drag?.kind === 'pan'
					? 'grabbing'
					: 'grab',
	);

	function localPoint(event: PointerEvent | WheelEvent): Point {
		const rect = host.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	function worldPoint(event: PointerEvent): Point {
		return screenToWorld(localPoint(event), editor.view, editor.bounds, editor.viewport);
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

	function onPointerDown(event: PointerEvent): void {
		const primary = event.button === PRIMARY_BUTTON;
		const measuring = primary && Boolean(activeTool.measures);
		const panning = event.button === MIDDLE_BUTTON || (primary && !activeTool.paints && !activeTool.measures);
		const painting = primary && Boolean(activeTool.paints) && editor.canPaintAt(worldPoint(event));
		if (!panning && !painting && !measuring) return;
		host.setPointerCapture(event.pointerId);
		drag = {
			kind: painting ? 'paint' : measuring ? 'measure' : 'pan',
			pointerId: event.pointerId,
			last: localPoint(event),
		};
		if (measuring) editor.startMeasure(worldPoint(event));
		if (painting) {
			pressureSensitive = event.pointerType === 'pen';
			samples = [];
			pageSamples = [];
			addSamples(event);
			trail.draw(strokeShape(pageSamples, brushOptions()));
		}
	}

	function onPointerMove(event: PointerEvent): void {
		cursor = worldPoint(event);
		if (!drag || drag.pointerId !== event.pointerId) return;
		if (drag.kind === 'pan') {
			const now = localPoint(event);
			editor.view = panBy(editor.view, now.x - drag.last.x, now.y - drag.last.y, editor.bounds, editor.viewport);
			drag = { ...drag, last: now };
			return;
		}
		if (drag.kind === 'measure') {
			editor.moveMeasure(worldPoint(event), event.shiftKey);
			return;
		}
		addSamples(event);
		trail.draw(strokeShape(pageSamples, brushOptions()));
	}

	function onPointerUp(event: PointerEvent): void {
		if (!drag || drag.pointerId !== event.pointerId) return;
		if (drag.kind === 'measure') {
			editor.endMeasure();
			drag = undefined;
			return;
		}
		const target = editor.paintTarget(activeTool);
		if (drag.kind === 'paint' && target && samples.length > 0) {
			editor.paint(target, strokeShape(samples, brushOptions()), editor.brush.corridorPx / ppm);
			trail.release(editor.revision);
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
		trail.cancel();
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
		trail.shown(editor.sceneRevision);
	});

	$effect(() => {
		editor.viewport;
		renderer?.setView({ centerX: editor.view.centerX, centerY: editor.view.centerY, pixelsPerMeter: ppm });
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
		renderer.setOverlay(
			{
				cursor:
					activeTool.paints && cursor && insideWorld
						? { ...cursor, radiusM: editor.brush.paintPx / 2 / ppm }
						: undefined,
				trail: trail.rings,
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

<div
	bind:this={host}
	class="absolute inset-0 touch-none select-none"
	style:cursor={cursorStyle}
	role="application"
	aria-label="Map canvas"
	data-op-count={editor.strokeCount}
	data-revision={editor.revision}
	data-scene-revision={editor.sceneRevision}
	data-style={editor.sceneStyle.id}
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={cancelStroke}
	onpointerleave={() => (cursor = undefined)}
></div>
