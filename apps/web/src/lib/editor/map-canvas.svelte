<script lang="ts">
	import type { PaintTarget } from '@map/doc';
	import { type StrokeSample, strokeOutline, strokeShape } from '@map/engine';
	import { MapRenderer } from '@map/render-pixi';
	import type { Ring } from '@map/scene';
	import { mode } from 'mode-watcher';
	import { onMount } from 'svelte';
	import { type CanvasTokens, readCanvasTokens, toHex } from '../theme/canvas-tokens';
	import {
		CLOSE_OUTLINE_PX,
		DEFAULT_ROUGHNESS,
		GRID_DOT_ALPHA,
		GRID_DOT_RADIUS_PX,
		GRID_LINE_ALPHA,
		GRID_LINE_WIDTH_PX,
		MOUSE_PRESSURE,
		MOUSE_WHEEL_MIN_DELTA,
		WHEEL_ZOOM_SENSITIVITY,
	} from './config';
	import type { Editor } from './editor.svelte';
	import type { PreviewRequest } from './engine-sessions';
	import { toolById } from './tools';
	import { contains, type Point, panBy, screenToWorld } from './view';

	let { editor, spaceHeld }: { editor: Editor; spaceHeld: boolean } = $props();

	const PREVIEW_ALPHA = 0.2;
	const TRAIL_ALPHA = 0.1;
	const PREVIEW_OUTLINE_PX = 1.25;
	const CURSOR_WIDTH_PX = 1.25;
	const MEASURE_WIDTH_PX = 1.5;
	const MEASURE_TICK_PX = 10;
	const PRIMARY_BUTTON = 0;
	const MIDDLE_BUTTON = 1;

	let host: HTMLDivElement;
	let renderer = $state.raw<MapRenderer>();
	let tokens = $state.raw<CanvasTokens>();
	let cursor = $state.raw<Point>();
	let preview = $state.raw<Ring[]>();
	let trail = $state.raw<Ring>();
	let drag = $state.raw<{ kind: 'paint' | 'pan' | 'measure'; pointerId: number; last: Point }>();
	/** The stroke on the ground (what it paints) and on the page (where it is drawn). */
	let samples: StrokeSample[] = [];
	let pageSamples: StrokeSample[] = [];
	let pressureSensitive = false;
	/** The committed stroke's preview stays visible until the engine delivers this revision. */
	let holdUntilRevision = $state<number>();
	/** Previews run in the engine worker: one at a time, latest wins, stale ones dropped. */
	let previewInFlight = false;
	let previewWanted = false;
	let strokeToken = 0;

	const scheme = $derived(mode.current ?? 'light');
	const activeTool = $derived(spaceHeld ? toolById('pan') : toolById(editor.tool));
	const ppm = $derived(editor.pixelsPerMeter);
	const insideWorld = $derived(cursor === undefined || contains(editor.bounds, cursor));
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
			closeDistanceM: CLOSE_OUTLINE_PX / ppm,
		};
	}

	/** The stroke drawn so far, as the engine would paint it. */
	function candidate(target: PaintTarget): PreviewRequest {
		const stroke = {
			id: 'preview',
			shape: strokeShape(samples, brushOptions()),
			corridorM: editor.brush.corridorPx / ppm,
			roughness: DEFAULT_ROUGHNESS,
		};
		return target.layer === 'surface'
			? { layer: 'surface', candidate: { ...stroke, value: target.value } }
			: { layer: target.layer, candidate: { ...stroke, value: target.value } };
	}

	/** Shows exactly what the stroke will change. */
	function schedulePreview(): void {
		previewWanted = true;
		if (!previewInFlight) void runPreview();
	}

	async function runPreview(): Promise<void> {
		const target = editor.paintTarget(activeTool);
		if (!previewWanted || !target || samples.length === 0) return;
		previewWanted = false;
		previewInFlight = true;
		const token = strokeToken;
		const rings = await editor.preview(candidate(target));
		previewInFlight = false;
		if (token === strokeToken && drag?.kind === 'paint') preview = rings;
		if (previewWanted) void runPreview();
	}

	function onPointerDown(event: PointerEvent): void {
		const primary = event.button === PRIMARY_BUTTON;
		const measuring = primary && Boolean(activeTool.measures);
		const panning = event.button === MIDDLE_BUTTON || (primary && !activeTool.paints && !activeTool.measures);
		const painting =
			primary && Boolean(activeTool.paints) && contains(editor.bounds, editor.groundPoint(worldPoint(event)));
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
			strokeToken += 1;
			addSamples(event);
			trail = strokeOutline(pageSamples, brushOptions());
			schedulePreview();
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
		trail = strokeOutline(pageSamples, brushOptions());
		schedulePreview();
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
			const { candidate: stroke } = candidate(target);
			editor.paint(target, stroke.shape, stroke.corridorM);
			holdUntilRevision = editor.revision;
			strokeToken += 1;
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
		strokeToken += 1;
		previewWanted = false;
		preview = undefined;
		trail = undefined;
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

	/** The sea's tone fills the canvas; land is drawn over it. */
	function seaColor(colorScheme: 'light' | 'dark'): number {
		return Number.parseInt(editor.style.palette[colorScheme].water.slice(1), 16);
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
		renderer?.setScene(editor.scene, editor.style.palette[scheme]);
	});

	$effect(() => {
		if (holdUntilRevision !== undefined && editor.sceneRevision >= holdUntilRevision) {
			holdUntilRevision = undefined;
			preview = undefined;
			trail = undefined;
		}
	});

	$effect(() => {
		editor.viewport;
		renderer?.setView({ centerX: editor.view.centerX, centerY: editor.view.centerY, pixelsPerMeter: ppm });
	});

	$effect(() => {
		if (!renderer || !tokens) return;
		const alpha = editor.grid === 'lines' ? GRID_LINE_ALPHA : GRID_DOT_ALPHA;
		renderer.setGrid(
			editor.grid === 'off'
				? undefined
				: {
						kind: editor.grid,
						levels: editor.gridLevels.map((level) => ({
							spacingM: level.meters,
							alpha: level.strength * alpha,
						})),
						extent: editor.bounds,
						color: toHex(tokens.grid),
						lineWidthPx: GRID_LINE_WIDTH_PX,
						dotRadiusPx: GRID_DOT_RADIUS_PX,
					},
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
				trail,
				preview,
				measure: editor.tool === 'measure' ? editor.measurement : undefined,
			},
			{
				cursorColor: toHex(tokens.fg),
				previewColor: toHex(tokens.selection),
				previewAlpha: PREVIEW_ALPHA,
				trailAlpha: TRAIL_ALPHA,
				previewOutlineWidthPx: PREVIEW_OUTLINE_PX,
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
	data-scene-revision={editor.sceneRevision}
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={cancelStroke}
	onpointerleave={() => (cursor = undefined)}
></div>
