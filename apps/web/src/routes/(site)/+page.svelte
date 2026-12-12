<!--
	The landing page (PLAN D98, D109), drawn for R1's scope: what MapKiln does, each claim beside a
	real render or a recording of the editor. Its copy is a draft under PLAN D96; the red notes
	mark what is still to come and are removed before launch.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { mode } from 'mode-watcher';
	import { ownMarks } from '#lib/account/own-marks.svelte.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import inkMapDarkHalf from '#lib/assets/about/ink-map-dark-1296.webp';
	import inkMapDark from '#lib/assets/about/ink-map-dark-2592.webp';
	import inkMapLightHalf from '#lib/assets/about/ink-map-light-1296.webp';
	import inkMapLight from '#lib/assets/about/ink-map-light-2592.webp';
	import climateDark8Half from '#lib/assets/landing/climate-dark-8-1190.webp';
	import climateDark8 from '#lib/assets/landing/climate-dark-8-2380.webp';
	import climateDark45Half from '#lib/assets/landing/climate-dark-45-1190.webp';
	import climateDark45 from '#lib/assets/landing/climate-dark-45-2380.webp';
	import climateDark58Half from '#lib/assets/landing/climate-dark-58-1190.webp';
	import climateDark58 from '#lib/assets/landing/climate-dark-58-2380.webp';
	import climateLight8Half from '#lib/assets/landing/climate-light-8-1190.webp';
	import climateLight8 from '#lib/assets/landing/climate-light-8-2380.webp';
	import climateLight45Half from '#lib/assets/landing/climate-light-45-1190.webp';
	import climateLight45 from '#lib/assets/landing/climate-light-45-2380.webp';
	import climateLight58Half from '#lib/assets/landing/climate-light-58-1190.webp';
	import climateLight58 from '#lib/assets/landing/climate-light-58-2380.webp';
	import editorDark from '#lib/assets/landing/editor-dark.mp4';
	import editorDarkPoster from '#lib/assets/landing/editor-dark-poster.webp';
	import editorLight from '#lib/assets/landing/editor-light.mp4';
	import editorLightPoster from '#lib/assets/landing/editor-light-poster.webp';
	import mapDarkHalf from '#lib/assets/landing/hero-map-dark-1296.webp';
	import mapDark from '#lib/assets/landing/hero-map-dark-2592.webp';
	import mapLightHalf from '#lib/assets/landing/hero-map-light-1296.webp';
	import mapLight from '#lib/assets/landing/hero-map-light-2592.webp';
	import inkDarkMiddle from '#lib/assets/landing/ink-dark-middle.webp';
	import inkLightMiddle from '#lib/assets/landing/ink-light-middle.webp';
	import parchmentMapDarkHalf from '#lib/assets/landing/parchment-map-dark-1296.webp';
	import parchmentMapDark from '#lib/assets/landing/parchment-map-dark-2592.webp';
	import parchmentMapLightHalf from '#lib/assets/landing/parchment-map-light-1296.webp';
	import parchmentMapLight from '#lib/assets/landing/parchment-map-light-2592.webp';
	import printDarkHalf from '#lib/assets/landing/print-dark-1296.webp';
	import printDark from '#lib/assets/landing/print-dark-2592.webp';
	import printLightHalf from '#lib/assets/landing/print-light-1296.webp';
	import printLight from '#lib/assets/landing/print-light-2592.webp';
	import riverDark from '#lib/assets/landing/river-dark.mp4';
	import riverDarkPoster from '#lib/assets/landing/river-dark-poster.webp';
	import riverLight from '#lib/assets/landing/river-light.mp4';
	import riverLightPoster from '#lib/assets/landing/river-light-poster.webp';
	import FounderFrame from '#lib/billing/founder-frame.svelte';
	import LatitudeView from '#lib/components/landing/latitude-view.svelte';
	import LoopVideo from '#lib/components/landing/loop-video.svelte';
	import { GALLERY_PATH, HERO_START_ID, HOME_PATH, PUBLIC_PAGE_WORDS, pageTitle, SITE_COLUMN } from '#lib/components/site/site.js';
	import { TODO_FRAME, TODO_FRAME_INSET } from '#lib/components/site/todo.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { SITE_HEADING as H2, SITE_TEXT as LEDE } from '#lib/styles/type.js';
	import { startDrawing } from '#lib/worlds/start-drawing.js';
	import { page } from '$app/state';

	const dark = $derived(mode.current === 'dark');

	type Sources = { src: string; width: number }[];
	const pair = (half: string, full: string, halfPx: number, fullPx: number): Sources => [
		{ src: half, width: halfPx },
		{ src: full, width: fullPx },
	];
	const srcset = (sources: Sources) => sources.map(({ src, width }) => `${src} ${width}w`).join(', ');

	/** The editor as recorded, 1.75 times as fast as it was drawn. */
	const EDITOR = { widthPx: 1280, heightPx: 800 };
	const RIVER = { widthPx: 1100, heightPx: 600 };
	/** The archipelago drawn whole, in each style. */
	const ARCHIPELAGO = { widthPx: 2591, heightPx: 1509, halfPx: 1296 };
	/** An 8K print of a world on its sheet, in Parchment, scaled down. */
	const PRINT = { widthPx: 2592, heightPx: 1315, halfPx: 1296 };
	const CLIMATE = { widthPx: 2380, heightPx: 1330, halfPx: 1190 };
	/** The map at reading size across the page: a wide band of the climate render about its middle. */
	const PLATE = { aspect: '21 / 8', focus: '50% 62%' };
	const INK = { widthPx: 1710, heightPx: 958 };
	/** The latitude the climate view opens at: the coldest of its three. */
	const CLIMATE_START = 58;
	const GALLERY_ASPECT = '4 / 3';

	const HALF_SIZES = '(min-width: 80rem) 38rem, (min-width: 48rem) 50vw, 100vw';
	const THIRD_SIZES = '(min-width: 80rem) 25rem, (min-width: 48rem) 33vw, 100vw';
	const QUARTER_SIZES = '(min-width: 64rem) 19rem, 50vw';

	const climate = $derived(
		(
			[
				[8, climateDark8Half, climateDark8, climateLight8Half, climateLight8, 'broadleaf forest and no snow on the range'],
				[45, climateDark45Half, climateDark45, climateLight45Half, climateLight45, 'temperate forest and snow on the highest peaks'],
				[58, climateDark58Half, climateDark58, climateLight58Half, climateLight58, 'spruce forest and the range under snow'],
			] as const
		).map(([degrees, darkHalf, darkFull, lightHalf, lightFull, what]) => ({
			degrees,
			sources: pair(dark ? darkHalf : lightHalf, dark ? darkFull : lightFull, CLIMATE.halfPx, CLIMATE.widthPx),
			alt: `The same country at ${degrees}° north: ${what}.`,
		})),
	);
	const plate = $derived(
		pair(dark ? climateDark45Half : climateLight45Half, dark ? climateDark45 : climateLight45, CLIMATE.halfPx, CLIMATE.widthPx),
	);
	const atlas = $derived(pair(dark ? mapDarkHalf : mapLightHalf, dark ? mapDark : mapLight, ARCHIPELAGO.halfPx, ARCHIPELAGO.widthPx));
	const ink = $derived(
		pair(dark ? inkMapDarkHalf : inkMapLightHalf, dark ? inkMapDark : inkMapLight, ARCHIPELAGO.halfPx, ARCHIPELAGO.widthPx),
	);
	const parchment = $derived(
		pair(
			dark ? parchmentMapDarkHalf : parchmentMapLightHalf,
			dark ? parchmentMapDark : parchmentMapLight,
			ARCHIPELAGO.halfPx,
			ARCHIPELAGO.widthPx,
		),
	);
	const styles = $derived([
		{ name: 'Ink', sources: ink },
		{ name: 'Atlas', sources: atlas },
		{ name: 'Parchment', sources: parchment },
	]);
	const print = $derived(pair(dark ? printDarkHalf : printLightHalf, dark ? printDark : printLight, PRINT.halfPx, PRINT.widthPx));
	const gallery = $derived([atlas, ink, climate[0]?.sources ?? [], climate[2]?.sources ?? []]);

	const TEXT_LINK = 'text-fg focus-visible:ring-focus-ring/50 rounded-sm font-medium underline decoration-1 underline-offset-4 outline-none focus-visible:ring-3';
	const CAPTION = 'text-fg-muted text-sm';
</script>

<svelte:head>
	<title>{pageTitle(HOME_PATH)}</title>
</svelte:head>

<section class="{SITE_COLUMN} grid items-end gap-12 pt-16 sm:pt-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
	<div class="flex flex-col gap-7 lg:pb-10">
		<h1 class="text-5xl leading-none font-semibold tracking-tight text-balance sm:text-7xl">{SITE.tagline}</h1>
		<p class={LEDE}>{PUBLIC_PAGE_WORDS[HOME_PATH].summary}</p>
		<!-- A phone is led to the gallery (PLAN D94): the editor needs a larger screen, and worlds are viewed by touch. -->
		<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
			<Button id={HERO_START_ID} size="lg" onclick={() => startDrawing()} class="max-sm:hidden">Start drawing</Button>
			<Button href={GALLERY_PATH} size="lg" class="sm:hidden">Browse the gallery</Button>
			<a href={GALLERY_PATH} class="{TEXT_LINK} max-sm:hidden">Browse the gallery</a>
		</div>
		<p class={CAPTION}>
			<span class="max-sm:hidden">It's free, and you can start without an account.</span>
			<span class="sm:hidden">The editor needs a larger screen and a mouse or pen.</span>
		</p>
	</div>
	<figure class="flex flex-col gap-2">
		<LoopVideo
			src={dark ? editorDark : editorLight}
			poster={dark ? editorDarkPoster : editorLightPoster}
			width={EDITOR.widthPx}
			height={EDITOR.heightPx}
			label="The MapKiln editor: an outline of land is painted and becomes an island with a coast, rivers and relief, then a range, a lake and a forest are added."
			class="overflow-hidden rounded-md border {TODO_FRAME}"
		/>
		<TodoNote>Stand-in recording. At launch this is the editor itself, open in a guest world (PLAN D94).</TodoNote>
	</figure>
</section>

<figure class="mt-24 flex flex-col gap-3 lg:mt-32">
	<img
		srcset={srcset(plate)}
		src={plate.at(-1)?.src}
		sizes="100vw"
		alt="Part of a world in the Atlas style: a range, forests, a lake, rivers, roads and the names of towns."
		class="block w-full object-cover {TODO_FRAME_INSET}"
		style:aspect-ratio={PLATE.aspect}
		style:object-position={PLATE.focus}
		loading="lazy"
		decoding="async"
	/>
	<figcaption class="{SITE_COLUMN} flex flex-wrap justify-between gap-2">
		<span class={CAPTION}>Part of a world drawn in MapKiln, in the Atlas style.</span>
		<TodoNote inline class="text-sm">Every picture outlined in red shows the test archipelago, to be drawn again from a world of Nico's (DEFERRED).</TodoNote>
	</figcaption>
</figure>

<div class="{SITE_COLUMN} flex flex-col gap-32 py-32">
	<section aria-labelledby="rivers" class="grid items-center gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
		<div class="flex flex-col gap-5">
			<h2 id="rivers" class={H2}>Paint a range across a river and the river finds a new course.</h2>
			<p class={LEDE}>
				Rain falls on the land and runs downhill to the sea. Raise ground in its way and the water turns aside, or cuts a
				gorge where there is no other way through.
			</p>
		</div>
		<div class="flex flex-col gap-2">
			<figure class="flex flex-col gap-2">
				<LoopVideo
					src={dark ? riverDark : riverLight}
					poster={dark ? riverDarkPoster : riverLightPoster}
					width={RIVER.widthPx}
					height={RIVER.heightPx}
					label="A range is painted across the middle of an island, and the streams on either side of it re-form to drain away from it."
					class="overflow-hidden rounded-md {TODO_FRAME}"
				/>
				<figcaption class={CAPTION}>A range painted across the middle of an island. The streams on either side now drain away from it.</figcaption>
			</figure>
			<TodoNote>Re-record on a world with one large river crossing the island, so the turn reads at a glance.</TodoNote>
		</div>
	</section>

	<section aria-labelledby="names" class="flex flex-col gap-10">
		<div class="grid gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-16">
			<h2 id="names" class={H2}>Click a place and type its name.</h2>
			<p class={LEDE}>
				MapKiln sets each name to the shape of what it names, so a river's name follows the river and a sea's name curves
				across the water. Names stay clear of each other as you add more, and you can drag any of them where you want it.
			</p>
		</div>
		<img
			src={dark ? inkDarkMiddle : inkLightMiddle}
			alt="A lakeside country in the Ink style, its towns, lake, river, roads and forest named, no name over another."
			width={INK.widthPx}
			height={INK.heightPx}
			class="block h-auto w-full rounded-md {TODO_FRAME}"
			loading="lazy"
			decoding="async"
		/>
	</section>

	<section aria-labelledby="climate" class="grid items-center gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
		<div class={TODO_FRAME}>
			<LatitudeView
			stops={climate}
			start={CLIMATE_START}
			width={CLIMATE.widthPx}
			height={CLIMATE.heightPx}
			sizes={HALF_SIZES}
			/>
		</div>
		<div class="flex flex-col gap-5">
			<h2 id="climate" class={H2}>Move a world toward the pole and its forests turn to spruce.</h2>
			<p class={LEDE}>
				Latitude sets how warm and wet the land is. In the cold, snow lies on the high ground and ice forms on the sea. Near
				the equator the trees grow broad, flat crowns.
			</p>
		</div>
	</section>

	<section aria-labelledby="styles" class="flex flex-col gap-10">
		<div class="flex max-w-3xl flex-col gap-5">
			<h2 id="styles" class={H2}>Switch a world between Ink, Atlas and Parchment at any time.</h2>
			<p class={LEDE}>A style changes how the map is drawn and nothing else. Your strokes, names and settings stay as they are.</p>
		</div>
		<div class="grid gap-6 md:grid-cols-3">
			{#each styles as style (style.name)}
				<figure class="flex flex-col gap-2">
					<img
						srcset={srcset(style.sources)}
						src={style.sources.at(-1)?.src}
						sizes={THIRD_SIZES}
						alt="The archipelago in the {style.name} style."
						width={ARCHIPELAGO.widthPx}
						height={ARCHIPELAGO.heightPx}
						class="block h-auto w-full rounded-md {TODO_FRAME}"
						loading="lazy"
						decoding="async"
					/>
					<figcaption class={CAPTION}>{style.name}</figcaption>
				</figure>
			{/each}
		</div>
	</section>

	<section aria-labelledby="print" class="grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
		<div class="flex flex-col gap-5">
			<h2 id="print" class={H2}>Print it at up to 8K, or export it as an SVG.</h2>
			<p class={LEDE}>Add a frame, the world's name, a north arrow and a scale bar if you want them.</p>
		</div>
		<img
			srcset={srcset(print)}
			src={print.at(-1)?.src}
			sizes={HALF_SIZES}
			alt="An island world printed in the Parchment style, with a frame, its name, a north arrow and a scale bar."
			width={PRINT.widthPx}
			height={PRINT.heightPx}
			class="block h-auto w-full rounded-md {TODO_FRAME}"
			loading="lazy"
			decoding="async"
		/>
	</section>

	<section aria-labelledby="together" class="grid items-center gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
		<TodoNote aspect="16 / 10">Recording: two people editing one world, each seeing the other's strokes appear (M5).</TodoNote>
		<div class="flex flex-col gap-5">
			<h2 id="together" class={H2}>Invite others to edit a world with you.</h2>
			<p class={LEDE}>Everyone sees each change as it is made. Share a link and anyone can look at the map without an account.</p>
			<p class="text-fg-muted">Only a world's owner ever pays. Editors and viewers never do.</p>
		</div>
	</section>

	<section aria-labelledby="gallery" class="flex flex-col gap-8">
		<div class="flex flex-wrap items-baseline justify-between gap-4">
			<h2 id="gallery" class={H2}>From the gallery</h2>
			<a href={GALLERY_PATH} class={TEXT_LINK}>Browse the gallery</a>
		</div>
		<ul class="grid grid-cols-2 gap-6 lg:grid-cols-4">
			{#each gallery as sources, i (i)}
				<li class="flex flex-col gap-1">
					<img
						srcset={srcset(sources)}
						src={sources.at(-1)?.src}
						sizes={QUARTER_SIZES}
						alt=""
						class="mb-1 block w-full rounded-md object-cover {TODO_FRAME}"
						style:aspect-ratio={GALLERY_ASPECT}
						loading="lazy"
						decoding="async"
					/>
					<TodoNote inline class="font-medium">World name</TodoNote>
					<TodoNote inline class="text-sm">by Author</TodoNote>
				</li>
			{/each}
		</ul>
		<TodoNote>The gallery's top listed worlds, their cards rendered on the server (D86, D101). Until launch, staff worlds (D94).</TodoNote>
	</section>

	<section aria-labelledby="pricing" class="grid gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-16">
		<div class="flex flex-col gap-5">
			<h2 id="pricing" class={H2}>MapKiln is free to use.</h2>
			<p class={LEDE}>
				The free tier has every tool, style and typeface, and keeps three of your worlds in the cloud.
			</p>
			<a href="/pricing" class="{TEXT_LINK} self-start">See pricing</a>
		</div>
		<dl class="flex flex-col gap-6 self-center">
			<div>
				<dt class="font-semibold">Free</dt>
				<dd class="text-fg-muted">3 cloud worlds with 2 editors each, PNG export up to 4K.</dd>
			</div>
			<div>
				<dt class="font-semibold">Regular, $36 a year</dt>
				<dd class="text-fg-muted">50 cloud worlds with up to 10 editors each, SVG and PNG up to 8K, all of a world's history.</dd>
			</div>
			<div>
				<dt class="font-semibold">Ultimate, $72 a year</dt>
				<dd class="text-fg-muted">1,000 cloud worlds, no limit on editors, and commercial use of what you export.</dd>
			</div>
			<p class={CAPTION}>Regular and Ultimate open when the founder offer ends.</p>
		</dl>
	</section>

	<FounderFrame
		brief
		signedIn={accountSession.status === 'signed-in'}
		founder={ownMarks.value.includes('founder')}
		signInHref={signInHref(new URL('/pricing', page.url.origin))}
		account={accountSession.account}
	/>

	<!-- Left off a phone, where no world can be started. -->
	<section aria-labelledby="start" class="flex flex-col items-start gap-5 max-sm:hidden">
		<h2 id="start" class={H2}>Start with a blank world or a continent generated from a seed.</h2>
		<div class="flex flex-wrap items-center gap-3">
			<Button size="lg" onclick={() => startDrawing()}>Start drawing</Button>
			<Button size="lg" variant="outline" onclick={() => startDrawing('starter')}>Starter continent</Button>
		</div>
	</section>
</div>
