<!--
	Exporting the map (PLAN §5, Export): a PNG image at a size chosen here, or an SVG document.
	Each shows what the world's card shows, its land with clear water round it, in the colors on
	screen. The wait shows as a bar, and Cancel stops it.
-->
<script lang="ts">
	import { mode } from 'mode-watcher';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { Progress } from '../components/ui/progress/index.js';
	import * as ToggleGroup from '../components/ui/toggle-group/index.js';
	import { downloadBlob, fileNameOf } from '../download';
	import type { Editor } from '../editor/editor.svelte';
	import { notify } from '../notify';
	import { previewBounds } from '../worlds/preview';
	import { DEFAULT_WORLD_NAME } from '../worlds/worlds';
	import { type ExportFormat, exportImage, exportVector, heightFor, IMAGE_SIZES, type ImageSize } from './export';

	let {
		open = $bindable(false),
		format,
		editor,
		worldName,
	}: { open?: boolean; format: ExportFormat; editor: Editor; worldName: string } = $props();

	const PERCENT = 100;
	const FORMATS = {
		image: { title: 'Export image', extension: '.png', done: 'Image exported' },
		vector: { title: 'Export SVG', extension: '.svg', done: 'SVG exported' },
	} as const;

	let sizeId = $state<ImageSize['id']>('4k');
	/** How far an export running has come, as a percent. */
	let progress = $state<number>();
	let controller: AbortController | undefined;

	const running = $derived(progress !== undefined);
	/** The map is behind the world (an edit not drawn yet): an export now would leave that edit out. */
	const behind = $derived(editor.waitingSince !== undefined);
	/** The whole world on its sheet where decorations are shown, else the land with clear water round it, as the world's card frames it. */
	const bounds = $derived(editor.scene ? (editor.scene.sheet?.bounds ?? previewBounds(editor.scene)) : undefined);
	const covers = $derived(
		editor.scene?.sheet ? "The world's map with its decorations" : 'The land with clear water round it',
	);
	const size = $derived(IMAGE_SIZES.find(({ id }) => id === sizeId) ?? IMAGE_SIZES[0]);
	const paperMm = $derived(
		bounds && editor.scene
			? {
					width: Math.round((bounds.maxX - bounds.minX) / editor.scene.metersPerMm),
					height: Math.round((bounds.maxY - bounds.minY) / editor.scene.metersPerMm),
				}
			: undefined,
	);

	function stop(): void {
		controller?.abort();
		controller = undefined;
		progress = undefined;
	}

	async function run(): Promise<void> {
		const { scene } = editor;
		if (!scene || !bounds || running || behind) return;
		const palette = editor.sceneStyle.palette[mode.current ?? 'light'];
		const current = new AbortController();
		controller = current;
		progress = 0;
		const request = { scene, palette, bounds, faces: editor.faces };
		const onProgress = (share: number) => {
			if (controller === current) progress = share * PERCENT;
		};
		try {
			const file =
				format === 'image'
					? await exportImage({ ...request, widthPx: size.widthPx }, onProgress, current.signal)
					: await exportVector(request, onProgress, current.signal);
			downloadBlob(file, fileNameOf(worldName, DEFAULT_WORLD_NAME, FORMATS[format].extension));
			notify.success(FORMATS[format].done);
			open = false;
		} catch (error) {
			if (current.signal.aborted) return;
			notify.error('Could not export the map', {
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			if (controller === current) {
				controller = undefined;
				progress = undefined;
			}
		}
	}
</script>

<Dialog.Root
	bind:open
	onOpenChange={(next) => {
		if (!next) stop();
	}}
>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>{FORMATS[format].title}</Dialog.Title>
			<Dialog.Description>{covers}, in the colors on screen.</Dialog.Description>
		</Dialog.Header>
		{#if format === 'image'}
			<div class="flex items-center justify-between gap-3">
				<ToggleGroup.Root
					type="single"
					variant="outline"
					value={sizeId}
					disabled={running}
					aria-label="Image size"
					onValueChange={(value) => {
						if (value) sizeId = value as ImageSize['id'];
					}}
				>
					{#each IMAGE_SIZES as each (each.id)}
						<ToggleGroup.Item value={each.id}>{each.label}</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
				{#if bounds}
					<span class="text-fg-muted text-sm tabular-nums">{size.widthPx} × {heightFor(bounds, size.widthPx)} px</span>
				{/if}
			</div>
		{:else if paperMm}
			<p class="text-fg-muted text-sm tabular-nums">{paperMm.width} × {paperMm.height} mm. Names, roads and marks are vectors.</p>
		{/if}
		{#if running}
			<Progress value={progress} aria-label="Exporting" />
		{:else if behind}
			<p class="text-fg-muted text-sm">Waiting for the map to update.</p>
		{/if}
		<Dialog.Footer>
			<Button variant="ghost" onclick={() => (open = false)}>Cancel</Button>
			<Button onclick={run} disabled={running || behind || !editor.scene}>Export</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
