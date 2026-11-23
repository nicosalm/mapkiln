<script lang="ts">
	import {
		foldSurface,
		paintDelta,
		pathsToRings,
		type StrokeSample,
		type SurfaceOp,
		strokeShape,
	} from '@map/engine';
	import { inkStyle } from '@map/packs';
	import { MapRenderer } from '@map/render-pixi';
	import type { Ring } from '@map/scene';
	import { mode } from 'mode-watcher';
	import { onMount } from 'svelte';
	import { type CanvasTokens, readCanvasTokens, toHex } from '../theme/canvas-tokens';
	import {
		CLOSE_OUTLINE_PX,
		CORRIDOR_PX,
		DEFAULT_ROUGHNESS,
		MOUSE_PRESSURE,
		MOUSE_WHEEL_MIN_DELTA,
		WHEEL_ZOOM_SENSITIVITY,
		WORLD,
		WORLD_FRAME,
	} from './config';
	import type { Editor } from './editor.svelte';
	import { toolById } from './tools';
	import { contains, type Point, panBy, pixelsPerMeter, screenToWorld } from './view';

	let { editor, spaceHeld }: { editor: Editor; spaceHeld: boolean } = $props();

	const PREVIEW_ALPHA = 0.3;
	const CURSOR_WIDTH_PX = 1.25;
	const PRIMARY_BUTTON = 0;
	const MIDDLE_BUTTON = 1;

	let host: HTMLDivElement;
	let renderer = $state.raw<MapRenderer>();
	let tokens = $state.raw<CanvasTokens>();
	let cursor = $state.raw<Point>();
	let preview = $state.raw<Ring[]>();
	let drag = $state.raw<{ kind: 'paint' | 'pan'; pointerId: number; last: Point }>();
	let samples: StrokeSample[] = [];
	let pressureSensitive = false;
	let landBefore: ReturnType<typeof foldSurface> | undefined;
	/** The committed stroke's preview stays visible until the engine delivers this revision. */
	let holdUntilRevision = $state<number>();
	let previewFrame: number | undefined;

	const scheme = $derived(mode.current ?? 'light');
	const activeTool = $derived(spaceHeld ? toolById('pan') : toolById(editor.tool));
	const ppm = $derived(pixelsPerMeter(editor.view, WORLD, editor.viewport));
	const insideWorld = $derived(cursor === undefined || contains(WORLD, cursor));
	const cursorStyle = $derived(
		activeTool.paints
			? insideWorld
				? 'none'
				: 'not-allowed'
			: drag?.kind === 'pan'
				? 'grabbing'
				: 'grab',
	);

	function localPoint(event: PointerEvent | WheelEvent): Point {
		const rect = host.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	function worldPoint(event: PointerEvent): Point {
		return screenToWorld(localPoint(event), editor.view, WORLD, editor.viewport);
	}

	function addSamples(event: PointerEvent): void {
		const events = event.getCoalescedEvents?.() ?? [event];
		for (const e of events.length > 0 ? events : [event]) {
			const p = worldPoint(e);
			samples.push({ x: p.x, y: p.y, pressure: pressureSensitive ? e.pressure : MOUSE_PRESSURE });
		}
	}

	function brushOptions() {
		return {
			diameterM: editor.brushPx / ppm,
			pressureSensitive,
			closeDistanceM: CLOSE_OUTLINE_PX / ppm,
		};
	}

	function candidate(value: SurfaceOp['value']): SurfaceOp {
		return {
			id: 'preview',
			value,
			shape: strokeShape(samples, brushOptions()),
			corridorM: CORRIDOR_PX / ppm,
			roughness: DEFAULT_ROUGHNESS,
		};
	}

	/** Shows exactly what the stroke will change, at most once per frame. */
	function schedulePreview(): void {
		if (previewFrame !== undefined) return;
		previewFrame = requestAnimationFrame(() => {
			previewFrame = undefined;
			const value = activeTool.paints;
			if (!value || samples.length === 0) return;
			landBefore ??= foldSurface(editor.ops, WORLD_FRAME);
			const delta = paintDelta(editor.ops, candidate(value), WORLD_FRAME, landBefore);
			preview = pathsToRings(delta, WORLD_FRAME.quantumM);
		});
	}

	function onPointerDown(event: PointerEvent): void {
		const panning = event.button === MIDDLE_BUTTON || (event.button === PRIMARY_BUTTON && !activeTool.paints);
		const painting =
			event.button === PRIMARY_BUTTON && activeTool.paints && contains(WORLD, worldPoint(event));
		if (!panning && !painting) return;
		host.setPointerCapture(event.pointerId);
		drag = { kind: painting ? 'paint' : 'pan', pointerId: event.pointerId, last: localPoint(event) };
		if (painting) {
			pressureSensitive = event.pointerType === 'pen';
			samples = [];
			landBefore = undefined;
			addSamples(event);
			schedulePreview();
		}
	}

	function onPointerMove(event: PointerEvent): void {
		cursor = worldPoint(event);
		if (!drag || drag.pointerId !== event.pointerId) return;
		if (drag.kind === 'pan') {
			const now = localPoint(event);
			editor.view = panBy(editor.view, now.x - drag.last.x, now.y - drag.last.y, WORLD, editor.viewport);
			drag = { ...drag, last: now };
			return;
		}
		addSamples(event);
		schedulePreview();
	}

	function onPointerUp(event: PointerEvent): void {
		if (!drag || drag.pointerId !== event.pointerId) return;
		if (drag.kind === 'paint' && activeTool.paints && samples.length > 0) {
			const op = candidate(activeTool.paints);
			editor.paint(op.value, op.shape, op.corridorM);
			holdUntilRevision = editor.revision;
			drag = undefined;
			samples = [];
			return;
		}
		cancelStroke();
	}

	export function cancelStroke(): void {
		drag = undefined;
		samples = [];
		landBefore = undefined;
		preview = undefined;
		if (previewFrame !== undefined) cancelAnimationFrame(previewFrame);
		previewFrame = undefined;
	}

	function onWheel(event: WheelEvent): void {
		event.preventDefault();
		const isMouseWheel =
			event.deltaX === 0 && Number.isInteger(event.deltaY) && Math.abs(event.deltaY) >= MOUSE_WHEEL_MIN_DELTA;
		if (event.ctrlKey || event.metaKey || isMouseWheel) {
			editor.zoomBy(Math.exp(-event.deltaY * WHEEL_ZOOM_SENSITIVITY), localPoint(event));
		} else {
			editor.view = panBy(editor.view, -event.deltaX, -event.deltaY, WORLD, editor.viewport);
		}
	}

	/** The sea's tone fills the canvas; land is drawn over it. */
	function seaColor(colorScheme: 'light' | 'dark'): number {
		return Number.parseInt(inkStyle.palette[colorScheme].water.slice(1), 16);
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
		renderer?.setScene(editor.scene, inkStyle.palette[scheme]);
	});

	$effect(() => {
		if (holdUntilRevision !== undefined && editor.sceneRevision >= holdUntilRevision) {
			holdUntilRevision = undefined;
			preview = undefined;
		}
	});

	$effect(() => {
		editor.viewport;
		renderer?.setView({ centerX: editor.view.centerX, centerY: editor.view.centerY, pixelsPerMeter: ppm });
	});

	$effect(() => {
		if (!renderer || !tokens) return;
		renderer.setOverlay(
			{
				cursor:
					activeTool.paints && cursor && insideWorld
						? { ...cursor, radiusM: editor.brushPx / 2 / ppm }
						: undefined,
				preview,
			},
			{
				cursorColor: toHex(tokens.fg),
				previewColor: toHex(tokens.selection),
				previewAlpha: PREVIEW_ALPHA,
				cursorWidthPx: CURSOR_WIDTH_PX,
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
	data-op-count={editor.ops.length}
	data-scene-revision={editor.sceneRevision}
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={cancelStroke}
	onpointerleave={() => (cursor = undefined)}
></div>
