<!--
	A world's picture across the top of its card, on the worlds page, in the trash and in the
	gallery: its map as last drawn. Where there is no map to show, the place says so in words, where it would stand
	as an empty block: a world with no land is drawn as one flat color of sea (`blank-picture.ts`),
	and a world this browser has not opened may have no picture at all. A picture is shown once it
	has loaded and been looked at, so a flat one is never seen first.
-->
<script lang="ts">
	import ImageOffIcon from '@lucide/svelte/icons/image-off';
	import SquareDashedIcon from '@lucide/svelte/icons/square-dashed';
	import { isBlankPicture } from './blank-picture';
	import { START_LABELS } from './start-labels';

	let {
		preview,
		loading = 'eager',
	}: {
		/** The address of the world's picture, in the color scheme the page is shown in. */
		preview?: string;
		/** Lazy for a picture below a page's first screen. */
		loading?: 'eager' | 'lazy';
	} = $props();

	/** What stands in a picture's place: a blank world under the name and icon the New world menu gives one. */
	const BLANK_WORLD = { label: START_LABELS.blank, icon: SquareDashedIcon };
	const NO_PREVIEW = { label: 'No preview', icon: ImageOffIcon };

	let image = $state<HTMLImageElement>();
	/** What became of the picture last asked for: whether it shows a map, shows none, or would not load. */
	let looked = $state.raw<{ picture: string; found: 'map' | 'blank' | 'failed' }>();
	const found = $derived(looked && looked.picture === preview ? looked.found : undefined);

	/** Looks at the picture that has loaded, once it is decoded too: until then Safari draws nothing from it. */
	async function look(): Promise<void> {
		const picture = preview;
		await image?.decode().catch(() => undefined);
		if (!picture || !image || picture !== preview) return;
		looked = { picture, found: isBlankPicture(image) ? 'blank' : 'map' };
	}
	function fail(): void {
		if (preview) looked = { picture: preview, found: 'failed' };
	}
	const empty = $derived.by(() => {
		if (!preview || found === 'failed') return NO_PREVIEW;
		return found === 'blank' ? BLANK_WORLD : undefined;
	});
</script>

<div class="bg-surface-sunken relative aspect-2/1 overflow-hidden rounded-t-lg border-b" data-slot="world-preview">
	{#if preview && !empty}
		<img
			bind:this={image}
			src={preview}
			alt=""
			{loading}
			decoding="async"
			class={['size-full object-cover', found !== 'map' && 'invisible']}
			draggable="false"
			onload={() => void look()}
			onerror={fail}
		/>
	{/if}
	{#if empty}
		<!-- For the eye, as the picture is: the card's own words name the world to a screen reader. -->
		<p class="text-fg-muted absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-xs" aria-hidden="true" data-slot="world-preview-empty">
			<empty.icon class="size-5" />
			{empty.label}
		</p>
	{/if}
</div>
