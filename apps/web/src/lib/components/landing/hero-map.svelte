<!--
	The landing page's first picture (PLAN D94): the editor itself, on the landing page's world,
	for anyone with a screen it fits; on a phone, which the editor does not fit, the recording of
	it at work. The editor is read once the page has drawn. Until it draws its own first map, the
	frame shows a still of that map with the editor's controls as they open, inert, and the bar
	that says it is opening.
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
	import { startDrawing, starting } from '#lib/worlds/start-drawing.svelte.js';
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
	const scheme = $derived(shownScheme());
	const openingSince = performance.now();

	let LiveEditor = $state.raw<Component<{ ondrawn?: () => void }>>();
	let drawn = $state(false);

	// The editor is read once the page has loaded, so that its half a megabyte of script never
	// competes with what the first paint waits for.
	$effect(() => {
		if (!fits.current || LiveEditor) return;
		let gone = false;
		const read = () =>
			void import('./live-editor.svelte').then((module) => {
				if (!gone) LiveEditor = module.default;
			});
		if (document.readyState === 'complete') read();
		else addEventListener('load', read, { once: true });
		return () => {
			gone = true;
			removeEventListener('load', read);
		};
	});
</script>

<figure class="flex flex-col gap-3 {className}">
	{#if fits.current}
		<div class="{FRAME} aspect-[16/10]">
			{#if !drawn}
				<img src={EDITOR_STILL[scheme]} alt="" class="absolute inset-0 size-full object-cover" decoding="async" />
			{/if}
			{#if LiveEditor}
				<LiveEditor ondrawn={() => (drawn = true)} />
			{:else}
				<div inert class="absolute inset-0">
					<EditorToolbar editor={OPENING_EDITOR} only={LANDING_TOOLS} brushSize={false} />
					<ZoomControls editor={OPENING_EDITOR} grid={false} />
					<LatitudeChoice latitude={OPENING_LATITUDE} onchoose={() => {}} />
				</div>
			{/if}
			<LoadingBar since={drawn ? undefined : openingSince} label={OPENING.label} done={OPENING.done} readoutAt="bottom" />
		</div>
		<figcaption class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
			<span class="text-fg-muted text-sm">What you paint on this map is kept once you open it in the editor.</span>
			<Button variant="outline" size="sm" onclick={() => startDrawing('landing')}>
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
