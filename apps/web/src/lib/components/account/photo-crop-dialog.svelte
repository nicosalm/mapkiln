<!--
	The crop step of a photo (PLAN D54): the picture chosen fills a square frame, the circle the
	avatar shows marked over it, and is dragged, moved with the arrow keys and zoomed until the
	circle holds what it should. Saving prepares the photo at its one size and sends it.
-->
<script lang="ts">
	import { CROP, type Crop, cropOf, dragged, squareOf, zoomed } from '../../account/photo-crop';
	import { photoBlob } from '../../account/photo-image';
	import Busy from '../busy.svelte';
	import { Button } from '../ui/button/index.js';
	import * as Dialog from '../ui/dialog/index.js';
	import { Slider } from '../ui/slider/index.js';

	let {
		open = $bindable(false),
		picture,
		busy = false,
		error,
		onsave,
	}: {
		open?: boolean;
		/** The picture chosen, read from its file. */
		picture?: ImageBitmap;
		busy?: boolean;
		/** Why the photo sent was not kept. */
		error?: string;
		onsave: (photo: Blob) => void;
	} = $props();

	/** The frame's side, in points. */
	const FRAME_PT = 288;
	const ZOOM_STEP = 0.01;
	const KEYS: Record<string, [number, number]> = {
		ArrowLeft: [1, 0],
		ArrowRight: [-1, 0],
		ArrowUp: [0, 1],
		ArrowDown: [0, -1],
	};

	let crop = $state<Crop | undefined>(undefined);
	let canvas = $state<HTMLCanvasElement>();
	let dragFrom: { x: number; y: number } | undefined;
	let failed = $state(false);

	$effect(() => {
		crop = picture ? cropOf(picture.width, picture.height) : undefined;
		failed = false;
	});

	$effect(() => {
		const context = canvas?.getContext('2d');
		if (!canvas || !context || !picture || !crop) return;
		const scale = window.devicePixelRatio;
		canvas.width = FRAME_PT * scale;
		canvas.height = FRAME_PT * scale;
		context.imageSmoothingQuality = 'high';
		const { x, y, side } = squareOf(crop);
		context.drawImage(picture, x, y, side, side, 0, 0, canvas.width, canvas.height);
	});

	function onpointerdown(event: PointerEvent) {
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		dragFrom = { x: event.clientX, y: event.clientY };
	}

	function onpointermove(event: PointerEvent) {
		if (!dragFrom || !crop) return;
		crop = dragged(crop, event.clientX - dragFrom.x, event.clientY - dragFrom.y, FRAME_PT);
		dragFrom = { x: event.clientX, y: event.clientY };
	}

	function onkeydown(event: KeyboardEvent) {
		const step = KEYS[event.key];
		if (!step || !crop) return;
		event.preventDefault();
		const by = CROP.keyStep * FRAME_PT;
		crop = dragged(crop, step[0] * by, step[1] * by, FRAME_PT);
	}

	function zoomTo(zoom: number) {
		if (crop) crop = zoomed(crop, zoom);
	}

	async function save() {
		if (!picture || !crop) return;
		try {
			onsave(await photoBlob(picture, crop));
		} catch {
			failed = true;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>Crop photo</Dialog.Title>
			<Dialog.Description id="photo-crop-hint">Drag the photo, or move it with the arrow keys, and zoom until the circle holds what it should.</Dialog.Description>
		</Dialog.Header>
		{#if crop}
			<div class="flex flex-col items-center gap-4">
				<!-- A widget of its own, as the map is: it takes the pointer's drags and the arrow keys itself. -->
				<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
				<div
					class="bg-surface-sunken focus-visible:ring-focus-ring/50 relative cursor-move touch-none overflow-hidden rounded-lg outline-none focus-visible:ring-3"
					style:width="{FRAME_PT}px"
					style:height="{FRAME_PT}px"
					role="application"
					aria-label="Photo position"
					aria-describedby="photo-crop-hint"
					tabindex="0"
					{onpointerdown}
					{onpointermove}
					onpointerup={() => (dragFrom = undefined)}
					onpointercancel={() => (dragFrom = undefined)}
					{onkeydown}
				>
					<canvas bind:this={canvas} class="size-full" aria-hidden="true"></canvas>
					<!-- What lies outside the avatar's circle is dimmed, so the circle reads as what will show. -->
					<span class="border-surface pointer-events-none absolute inset-0 rounded-full border-2 shadow-[0_0_0_100vmax_var(--scrim)]" aria-hidden="true"></span>
				</div>
				<div class="flex w-full items-center gap-3">
				<span class="text-fg-muted text-sm" aria-hidden="true">Zoom</span>
				<Slider
					type="single"
					class="w-full"
					min={CROP.minZoom}
					max={CROP.maxZoom}
					step={ZOOM_STEP}
					value={crop.zoom}
					onValueChange={zoomTo}
					thumbLabel="Zoom"
				/>
				</div>
			</div>
		{/if}
		{#if failed}
			<p role="alert" class="text-danger-text text-sm">This browser could not prepare the photo. Try another browser.</p>
		{:else if error}
			<p role="alert" class="text-danger-text text-sm">{error}</p>
		{/if}
		<Dialog.Footer>
			<Button type="button" variant="ghost" onclick={() => (open = false)}>Cancel</Button>
			<Button type="button" disabled={busy || !crop} onclick={() => void save()}>
				{#if busy}<Busy>Saving</Busy>{:else}Save{/if}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
