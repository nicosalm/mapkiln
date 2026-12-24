<!--
	Exporting the map (PLAN §5, Export): a PNG image at a size chosen here, or an SVG document.
	Each shows what the world's card shows, its land with clear water round it, in the colors on
	screen. The wait shows as a bar, and Cancel stops it. What the plan that holds the world does
	not allow (D87) stays in reach and says why: a size too wide in its tooltip, SVG in the dialog.
-->
<script lang="ts">
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { Progress } from '../components/ui/progress/index.js';
	import * as ToggleGroup from '../components/ui/toggle-group/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { downloadBlob, fileNameOf } from '../download';
	import type { Editor } from '../editor/editor.svelte';
	import { tellFailure } from '../errors/failures-told';
	import { TRY_AGAIN } from '../failures';
	import { notify } from '../notify';
	import { UNAVAILABLE } from '../styles/surfaces.js';
	import { shownScheme } from '../theme/scheme';
	import { previewBounds } from '../worlds/preview';
	import { DEFAULT_WORLD_NAME } from '../worlds/worlds';
	import {
		EVERYTHING,
		type ExportAllowance,
		type Exporter,
		largestAllowed,
		sizeAllowed,
		sizeHeldBack,
		svgHeldBack,
	} from './allowance';
	import { type ExportFormat, exportImage, exportVector, IMAGE_SIZES, type ImageSize, pixelsFor } from './export';

	let {
		open = $bindable(false),
		format,
		editor,
		worldName,
		allowance = EVERYTHING,
		exporter = 'owner',
	}: {
		open?: boolean;
		format: ExportFormat;
		editor: Editor;
		worldName: string;
		/** What the plan that holds the world allows of an export. */
		allowance?: ExportAllowance;
		/** Who is exporting, for whose plan a limit is said to be. */
		exporter?: Exporter;
	} = $props();

	const PERCENT = 100;
	const NOTHING_DOWNLOADED = 'Nothing was downloaded.';
	/** Large images can run out of browser memory. */
	const SMALLER_SIZE = 'Try again, or choose a smaller size.';
	const FORMATS = {
		image: { title: 'Export image', extension: '.png', done: 'Image exported' },
		vector: { title: 'Export SVG', extension: '.svg', done: 'SVG exported' },
	} as const;

	/** The size asked for: the one exported is no wider than the plan allows. */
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
		editor.scene?.sheet ? 'The full map with its decorations' : 'Cropped to the land',
	);
	const size = $derived.by(() => {
		const asked = IMAGE_SIZES.find(({ id }) => id === sizeId) ?? IMAGE_SIZES[0];
		return sizeAllowed(allowance, asked) ? asked : (largestAllowed(allowance) ?? asked);
	});
	/** Why nothing of this kind is exported here, where the plan allows none of it. */
	const heldBack = $derived.by(() => {
		if (format === 'vector') return allowance.svg ? undefined : svgHeldBack(exporter);
		return largestAllowed(allowance) ? undefined : sizeHeldBack(IMAGE_SIZES[0], allowance, exporter);
	});

	function chooseSize(value: string): void {
		const chosen = IMAGE_SIZES.find(({ id }) => id === value);
		if (chosen && sizeAllowed(allowance, chosen)) sizeId = chosen.id;
	}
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
		if (!scene || !bounds || running || behind || heldBack) return;
		const palette = editor.sceneStyle.palette[shownScheme()];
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
					? await exportImage({ ...request, longSidePx: size.longSidePx }, onProgress, current.signal)
					: await exportVector(request, onProgress, current.signal);
			downloadBlob(file, fileNameOf(worldName, DEFAULT_WORLD_NAME, FORMATS[format].extension));
			notify.success(FORMATS[format].done);
			open = false;
		} catch (error) {
			if (current.signal.aborted) return;
			console.error('Exporting the map failed', error);
			tellFailure(error, 'exporting');
			notify.error('Could not export the map', {
				description: format === 'image' ? `${NOTHING_DOWNLOADED} ${SMALLER_SIZE}` : `${NOTHING_DOWNLOADED} ${TRY_AGAIN}`,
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
		{#if heldBack}
			<p class="text-sm">
				{heldBack}
				{#if exporter !== 'visitor'}<a class="whitespace-nowrap underline underline-offset-2" href="/pricing">See pricing</a>{/if}
			</p>
		{:else if format === 'image'}
			<div class="flex items-center justify-between gap-3">
				<!-- One size is always chosen. A size the plan does not allow stays in reach, so that its tooltip can say why. -->
				<ToggleGroup.Root
					type="single"
					variant="outline"
					bind:value={() => size.id, chooseSize}
					disabled={running}
					aria-label="Image size"
				>
					{#each IMAGE_SIZES as each (each.id)}
						{#if sizeAllowed(allowance, each)}
							<ToggleGroup.Item value={each.id}>{each.label}</ToggleGroup.Item>
						{:else}
							<Tooltip.Root>
								<Tooltip.Trigger>
									{#snippet child({ props })}
										<ToggleGroup.Item
											{...props}
											value={each.id}
											aria-disabled="true"
											class={UNAVAILABLE}
										>
											{each.label}
										</ToggleGroup.Item>
									{/snippet}
								</Tooltip.Trigger>
								<Tooltip.Content side="bottom" class="max-w-56">{sizeHeldBack(each, allowance, exporter)}</Tooltip.Content>
							</Tooltip.Root>
						{/if}
					{/each}
				</ToggleGroup.Root>
				{#if bounds}
					{@const pixels = pixelsFor(bounds, size.longSidePx)}
					<span class="text-fg-muted text-sm tabular-nums">{pixels.widthPx} × {pixels.heightPx} px</span>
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
			<Button onclick={run} disabled={running || behind || !editor.scene || heldBack !== undefined}>Export</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
