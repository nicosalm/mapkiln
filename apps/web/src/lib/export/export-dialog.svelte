<!--
	Exporting the map (PLAN §5, Export; D159): a PNG image at a size chosen here, or an SVG
	document. A preview shows the area and the colors chosen: the full map, the land with clear
	water round it or what the canvas shows, by day or by night. The colors start as those on
	screen. The wait shows as a bar, and Cancel stops it. What the plan that holds the world does
	not allow (D87) is said in the dialog, where a tooltip would never open on a touch screen.
-->
<script lang="ts">
	import type { ColorScheme } from '@map/scene';
	import { PRICING_PATH } from '../components/site/site';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { Progress } from '../components/ui/progress/index.js';
	import * as ToggleGroup from '../components/ui/toggle-group/index.js';
	import { downloadBlob, fileNameOf } from '../download';
	import type { Editor } from '../editor/editor.svelte';
	import { tellFailure } from '../errors/failures-told';
	import { TRY_AGAIN } from '../failures';
	import { notify } from '../notify';
	import { UNAVAILABLE } from '../styles/surfaces.js';
	import { FIELD_LABEL, TEXT_LINK } from '../styles/type.js';
	import { shownScheme } from '../theme/scheme';
	import { DEFAULT_WORLD_NAME } from '../worlds/worlds';
	import {
		EVERYTHING,
		type ExportAllowance,
		type Exporter,
		type Limit,
		largestAllowed,
		sizeAllowed,
		sizeHeldBack,
		svgHeldBack,
	} from './allowance';
	import { type AreaId, exportAreas, firstArea } from './areas';
	import { type ExportFormat, exportImage, exportVector, IMAGE_SIZES, type ImageSize, pixelsFor } from './export';
	import ExportPreview from './export-preview.svelte';

	let {
		open = $bindable(false),
		format,
		editor,
		worldName,
		allowance = EVERYTHING,
		exporter = 'owner',
		own,
	}: {
		open?: boolean;
		format: ExportFormat;
		editor: Editor;
		worldName: string;
		/** What the plan that holds the world allows of an export. */
		allowance?: ExportAllowance;
		/** Who is exporting, for whose plan a limit is said to be. */
		exporter?: Exporter;
		/** What the plan of someone in another's world allows them. */
		own?: ExportAllowance;
	} = $props();

	const PERCENT = 100;
	const NOTHING_DOWNLOADED = 'Nothing was downloaded.';
	/** Large images can run out of browser memory. */
	const SMALLER_SIZE = 'Try again, or choose a smaller size.';
	const FORMATS = {
		image: { title: 'Export image', extension: '.png', done: 'Image exported' },
		vector: { title: 'Export SVG', extension: '.svg', done: 'SVG exported' },
	} as const;
	const SCHEMES: readonly { id: ColorScheme; label: string }[] = [
		{ id: 'light', label: 'Light' },
		{ id: 'dark', label: 'Dark' },
	];
	const id = $props.id();

	/** The size asked for: the one exported is no wider than the plan allows. */
	let sizeId = $state<ImageSize['id']>('4k');
	/** How far an export running has come, as a percent. */
	let progress = $state<number>();
	let controller: AbortController | undefined;

	const running = $derived(progress !== undefined);
	/** The map is behind the world (an edit not drawn yet): an export now would leave that edit out. */
	const behind = $derived(editor.waitingSince !== undefined);
	/** The area and the colors asked for, once either is chosen. They are kept for the next export. */
	let areaId = $state<AreaId>();
	let schemeId = $state<ColorScheme>();
	const areas = $derived(open && editor.scene ? exportAreas(editor.scene, editor.pageShown) : []);
	const area = $derived(areas.find((each) => each.id === areaId) ?? firstArea(areas));
	const bounds = $derived(area?.bounds);
	const scheme = $derived(schemeId ?? shownScheme());
	/** What is exported, but for its size: the preview draws the same. */
	const request = $derived(
		editor.scene && bounds
			? { scene: editor.scene, palette: editor.sceneStyle.palette[scheme], bounds, faces: editor.faces, scheme }
			: undefined,
	);
	const size = $derived.by(() => {
		const asked = IMAGE_SIZES.find(({ id }) => id === sizeId) ?? IMAGE_SIZES[0];
		return sizeAllowed(allowance, asked) ? asked : (largestAllowed(allowance) ?? asked);
	});
	/** Why the larger sizes cannot be chosen, where the plan allows some and not all. */
	const largerHeldBack = $derived.by(() => {
		const larger = IMAGE_SIZES.find((each) => !sizeAllowed(allowance, each));
		return larger && sizeHeldBack(larger, allowance, exporter, own);
	});
	/** Why nothing of this kind is exported here, where the plan allows none of it. */
	const heldBack = $derived.by(() => {
		if (format === 'vector') return allowance.svg ? undefined : svgHeldBack(exporter, own);
		return largestAllowed(allowance) ? undefined : sizeHeldBack(IMAGE_SIZES[0], allowance, exporter, own);
	});

	function chooseArea(value: string): void {
		areaId = areas.find((each) => each.id === value)?.id ?? areaId;
	}

	function chooseScheme(value: string): void {
		schemeId = SCHEMES.find((each) => each.id === value)?.id ?? schemeId;
	}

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
		if (!request || running || behind || heldBack) return;
		const current = new AbortController();
		controller = current;
		progress = 0;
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

{#snippet said({ why, upgradable }: Limit)}
	{why}
	{#if upgradable}<a class="{TEXT_LINK} whitespace-nowrap" href={PRICING_PATH}>See pricing</a>{/if}
{/snippet}

<!-- A row's choices, one of which is always chosen. -->
{#snippet choices(row: string, options: readonly { id: string; label: string }[], chosen: string | undefined, choose: (value: string) => void)}
	<ToggleGroup.Root
		type="single"
		variant="outline"
		bind:value={() => chosen ?? '', choose}
		disabled={running}
		aria-labelledby="{id}-{row}"
	>
		{#each options as option (option.id)}
			<ToggleGroup.Item value={option.id}>{option.label}</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
{/snippet}

<Dialog.Root
	bind:open
	onOpenChange={(next) => {
		if (!next) stop();
	}}
>
	<Dialog.Content class="sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{FORMATS[format].title}</Dialog.Title>
		</Dialog.Header>
		{#if heldBack}
			<p class="text-sm">{heldBack.why}</p>
		{:else}
			{#if request}<ExportPreview {request} />{/if}
			<div class="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-6 gap-y-3">
				<span id="{id}-area" class={FIELD_LABEL}>Area</span>
				{@render choices('area', areas, area?.id, chooseArea)}
				<span id="{id}-colors" class={FIELD_LABEL}>Colors</span>
				{@render choices('colors', SCHEMES, scheme, chooseScheme)}
				<span id="{id}-size" class={FIELD_LABEL}>Size</span>
				{#if format === 'image'}
					<div class="flex items-center justify-between gap-3">
						<!-- One size is always chosen. A size the plan does not allow stays in reach, and what stands below says why. -->
						<ToggleGroup.Root
							type="single"
							variant="outline"
							bind:value={() => size.id, chooseSize}
							disabled={running}
							aria-labelledby="{id}-size"
						>
							{#each IMAGE_SIZES as each (each.id)}
								{@const allowed = sizeAllowed(allowance, each)}
								<ToggleGroup.Item
									value={each.id}
									aria-disabled={allowed ? undefined : 'true'}
									aria-describedby={allowed ? undefined : `${id}-larger`}
									class={UNAVAILABLE}
								>
									{each.label}
								</ToggleGroup.Item>
							{/each}
						</ToggleGroup.Root>
						{#if bounds}
							{@const pixels = pixelsFor(bounds, size.longSidePx)}
							<span class="text-fg-muted font-mono text-xs tabular-nums">{pixels.widthPx} × {pixels.heightPx} px</span>
						{/if}
					</div>
					{#if largerHeldBack}
						<p id="{id}-larger" class="text-fg-muted col-start-2 -mt-1">{@render said(largerHeldBack)}</p>
					{/if}
				{:else if paperMm}
					<span class="text-fg-muted tabular-nums">{paperMm.width} × {paperMm.height} mm. Names, roads and symbols stay sharp at any size.</span>
				{/if}
			</div>
		{/if}
		<Dialog.Footer class="items-center">
			<!-- What is waited for stands beside the buttons, so the dialog keeps its height. -->
			{#if running}
				<Progress value={progress} aria-label="Exporting" class="mr-2 flex-1" />
			{:else if behind}
				<p class="text-fg-muted flex-1">Waiting for the map to update.</p>
			{/if}
			{#if heldBack}
				<Button variant="outline" onclick={() => (open = false)}>Close</Button>
				{#if heldBack.upgradable}<Button href={PRICING_PATH}>See pricing</Button>{/if}
			{:else}
				<Button variant="outline" onclick={() => (open = false)}>Cancel</Button>
				<Button onclick={run} disabled={running || behind || !request}>Export</Button>
			{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
