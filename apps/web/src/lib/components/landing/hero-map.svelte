<!--
	The landing page's first picture (PLAN D94): the editor itself, on the landing page's world,
	for anyone with a screen it fits; on a phone, which the editor does not fit, the recording of
	it at work. The editor is read once the page has drawn. Until it draws its own first map, the
	frame shows a still of that map with the editor's controls as they open, inert, and the bar
	that says it is opening. A line over its corner invites the visitor to try it, as the caption
	under it says what becomes of what they paint: the editor had read as a picture or a recording.
-->
<script lang="ts">
	import type { Component } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import Busy from '#lib/components/busy.svelte';
	import LoadingBar from '#lib/components/loading-bar.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import EditorToolbar from '#lib/editor/editor-toolbar.svelte';
	import ZoomControls from '#lib/editor/zoom-controls.svelte';
	import { PAGE_CARD } from '#lib/styles/surfaces.js';
	import { shownScheme } from '#lib/theme/scheme.js';
	import { START_AHEAD, startDrawing, starting } from '#lib/worlds/start-drawing.svelte.js';
	import { EDITOR_FITS, LANDING_TOOLS, OPENING_EDITOR, OPENING_LATITUDE } from './landing-editor.js';
	import LatitudeChoice from './latitude-choice.svelte';
	import LoopVideo from './loop-video.svelte';
	import { EDITOR_RECORDING, EDITOR_STILL } from './pictures.js';

	let { class: className = '' }: { class?: string } = $props();

	const fits = new MediaQuery(EDITOR_FITS);
	/** The recording's own size, 1.75 times as fast as it was drawn. */
	const RECORDING = { widthPx: 1280, heightPx: 800 };
	const FRAME = `${PAGE_CARD} relative overflow-hidden`;
	const OPENING = { label: 'Opening the editor', done: 'Editor opened' };
	const INVITATION = 'Try it out yourself!';
	const scheme = $derived(shownScheme());
	const openingSince = performance.now();

	let LiveEditor = $state.raw<Component<{ ondrawn?: () => void }>>();
	let drawn = $state(false);
	let still = $state.raw<HTMLImageElement>();

	// The editor is read once the page is painted with the still the editor takes the place of, or
	// without it where it cannot be read, so that its half a megabyte of script never competes with
	// what the first paint waits for. The window's `load` would wait for the analytics server too.
	$effect(() => {
		if (!still || LiveEditor) return;
		let gone = false;
		const read = () => {
			if (gone) return;
			void import('#lib/editor/engine-client.js').then(({ startEngineAhead }) => startEngineAhead());
			void import('./live-editor.svelte').then((module) => {
				if (!gone) LiveEditor = module.default;
			});
		};
		const oncePainted = () => requestAnimationFrame(() => setTimeout(read));
		still.decode().then(oncePainted, oncePainted);
		return () => {
			gone = true;
		};
	});
</script>

<figure class="flex flex-col gap-3 {className}">
	{#if fits.current}
		<p class="text-fg font-hand flex items-end gap-1 text-xl">
			{INVITATION}
			<!--
				An arrow in the hand's own pen, its stem as thick as the words' and its strokes a little
				uneven, that turns from the line down toward the map: its tail level with the middle of the
				words, its tip level with their foot, as far from the frame as they are.
			-->
			<svg class="mb-[-0.25rem] h-7 w-11" viewBox="0 0 44 28" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M2 10.5 C 8 8.8, 15 8, 22 9.4 C 29 10.8, 33 15.5, 34 24" />
				<path d="M30.4 19.8 Q 32.4 21.5, 34 24 Q 35 21, 36.6 18" />
			</svg>
		</p>
		<div class={[FRAME, 'aspect-[16/10]', !drawn && 'cursor-progress']}>
			{#if !drawn}
				<img bind:this={still} src={EDITOR_STILL[scheme]} alt="" class="absolute inset-0 size-full object-cover" decoding="async" />
			{/if}
			{#if LiveEditor}
				<LiveEditor ondrawn={() => (drawn = true)} />
			{:else}
				<div inert class="absolute inset-0">
					<EditorToolbar editor={OPENING_EDITOR} only={LANDING_TOOLS} />
					<ZoomControls editor={OPENING_EDITOR} grid={false} />
					<LatitudeChoice latitude={OPENING_LATITUDE} onchoose={() => {}} />
				</div>
			{/if}
			<LoadingBar since={drawn ? undefined : openingSince} label={OPENING.label} done={OPENING.done} readoutAt="bottom" />
		</div>
		<figcaption class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
			<span class="text-fg-muted text-sm">Open this map in the editor to keep it and explore the full suite of tools.</span>
			<Button variant="outline" size="sm" {...START_AHEAD} onclick={() => startDrawing('landing')}>
				{#if starting.now === 'landing'}<Busy>Opening</Busy>{:else}Open in the editor{/if}
			</Button>
		</figcaption>
	{:else}
		<LoopVideo
			recording={EDITOR_RECORDING[scheme]}
			eager
			width={RECORDING.widthPx}
			height={RECORDING.heightPx}
			label="The MapKiln editor: an outline of land is painted and becomes an island with a coast, rivers and relief, then a range, a lake and a forest are added."
			class={FRAME}
		/>
	{/if}
</figure>
