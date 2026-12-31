<!--
	The landing page's first picture (PLAN D94): the editor itself, on the landing page's world,
	for anyone with a screen it fits; on a phone, which the editor does not fit, the recording of
	it at work. The editor is read once the page has drawn. Until it draws its own first map, the
	frame shows a still of that map with the editor's controls as they open, inert, and the bar
	that says it is opening. Where it cannot be opened the still says so. A line over its corner invites the visitor to try it, as the caption
	under it says what becomes of what they paint: the editor had read as a picture or a recording.
-->
<script lang="ts">
	import type { Component } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import Busy from '#lib/components/busy.svelte';
	import LoadingBar from '#lib/components/loading-bar.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import CannotDraw from '#lib/editor/cannot-draw.svelte';
	import { tellFailure } from '#lib/errors/failures-told.js';
	import { FLOAT_CARD, PAGE_CARD } from '#lib/styles/surfaces.js';
	import { shownScheme } from '#lib/theme/scheme.js';
	import { START_AHEAD, startDrawing, starting } from '#lib/worlds/start-drawing.svelte.js';
	import LandingControls from './landing-controls.svelte';
	import { EDITOR_FITS, OPENING_EDITOR, OPENING_LATITUDE, type OpeningFailure } from './landing-editor.js';
	import LoopVideo from './loop-video.svelte';
	import { editorStill, recordingOf } from './pictures.js';

	let { class: className = '' }: { class?: string } = $props();

	const fits = new MediaQuery(EDITOR_FITS);
	/** The recording's own size. */
	const RECORDING = { widthPx: 1280, heightPx: 800 };
	const FRAME = `${PAGE_CARD} relative overflow-hidden`;
	const OPENING = { label: 'Opening the editor', done: 'Editor opened' };
	const INVITATION = 'Try it out yourself!';
	const scheme = $derived(shownScheme());
	const openingSince = performance.now();

	let LiveEditor =
		$state.raw<Component<{ ondrawn?: () => void; onfailed?: (failure: OpeningFailure) => void }>>();
	let drawn = $state(false);
	/** Why the editor could not be opened, if it could not. */
	let failed = $state<OpeningFailure>();
	let still = $state.raw<HTMLImageElement>();

	// The editor is read once the page is painted with the still the editor takes the place of, or
	// without it where it cannot be read, so that its half a megabyte of script never competes with
	// what the first paint waits for. The window's `load` would wait for the analytics server too.
	$effect(() => {
		if (!still || LiveEditor || failed) return;
		let gone = false;
		const read = () => {
			if (gone) return;
			// Only a head start: the editor asks for the engine itself, and says where it cannot be had.
			void import('#lib/editor/engine-client.js').then(({ startEngineAhead }) => startEngineAhead(), () => {});
			import('./live-editor.svelte').then(
				(module) => {
					if (!gone) LiveEditor = module.default;
				},
				(error: unknown) => {
					console.error('The landing page’s editor could not be read', error);
					tellFailure(error, 'opening the landing page’s editor');
					if (!gone) failed = 'unloaded';
				},
			);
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
		<!-- Where there is nothing to try, the line keeps its room, and the page its places. -->
		<p class={['text-fg font-hand flex items-end gap-1 text-xl', failed && 'invisible']}>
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
		<div class={[FRAME, 'aspect-[16/10]', !drawn && !failed && 'cursor-progress']}>
			{#if !drawn}
				<img bind:this={still} src={editorStill(scheme)} alt="" class="absolute inset-0 size-full object-cover" decoding="async" />
			{/if}
			{#if failed}
				<div class="absolute inset-0 flex items-center justify-center p-6">
					{#if failed === 'undrawable'}
						<CannotDraw />
					{:else}
						<div class="{FLOAT_CARD} flex flex-col items-center gap-3 p-4 text-sm">
							<p role="alert" class="font-medium">Could not open the editor.</p>
							<Button variant="outline" size="sm" onclick={() => location.reload()}>Reload the page</Button>
						</div>
					{/if}
				</div>
			{:else if LiveEditor}
				<LiveEditor ondrawn={() => (drawn = true)} onfailed={(failure) => (failed = failure)} />
			{:else}
				<div inert class="absolute inset-0">
					<LandingControls editor={OPENING_EDITOR} latitude={OPENING_LATITUDE} onlatitude={() => {}} />
				</div>
			{/if}
			<LoadingBar
				since={drawn || failed ? undefined : openingSince}
				label={OPENING.label}
				done={OPENING.done}
				quiet={failed !== undefined}
				readoutAt="bottom"
			/>
		</div>
		<figcaption class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
			<span class="text-fg-muted text-sm">Open this map in the editor to keep it and use every tool.</span>
			<Button variant="outline" size="sm" {...START_AHEAD} onclick={() => startDrawing('landing')}>
				{#if starting.now === 'landing'}<Busy>Opening</Busy>{:else}Open in the editor{/if}
			</Button>
		</figcaption>
	{:else}
		<LoopVideo
			recording={recordingOf('editor', scheme)}
			eager
			width={RECORDING.widthPx}
			height={RECORDING.heightPx}
			label="An outline is painted on the open sea and becomes an island with rivers. A mountain range and forests are added, then a capital, Port Fairwind, and the island is claimed as the realm of Elturon."
			class={FRAME}
		/>
	{/if}
</figure>
