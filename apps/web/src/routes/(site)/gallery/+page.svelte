<!--
	The gallery (PLAN D86, D94, D101), drawn for R1's scope: worlds their owners have listed, as
	cards ranked Hot or New, each opening its live read-only view. Nothing is listed yet: the cards
	stand in with renders of the test archipelago, and the red notes mark what waits on M5 and M6b.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { mode } from 'mode-watcher';
	import inkMapDark from '#lib/assets/about/ink-map-dark-1296.webp';
	import inkMapLight from '#lib/assets/about/ink-map-light-1296.webp';
	import climateDark8 from '#lib/assets/landing/climate-dark-8-1190.webp';
	import climateDark45 from '#lib/assets/landing/climate-dark-45-1190.webp';
	import climateDark58 from '#lib/assets/landing/climate-dark-58-1190.webp';
	import climateLight8 from '#lib/assets/landing/climate-light-8-1190.webp';
	import climateLight45 from '#lib/assets/landing/climate-light-45-1190.webp';
	import climateLight58 from '#lib/assets/landing/climate-light-58-1190.webp';
	import mapDark from '#lib/assets/landing/hero-map-dark-1296.webp';
	import mapLight from '#lib/assets/landing/hero-map-light-1296.webp';
	import inkDarkMiddle from '#lib/assets/landing/ink-dark-middle.webp';
	import inkLightMiddle from '#lib/assets/landing/ink-light-middle.webp';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import { TODO_FRAME } from '#lib/components/site/todo.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';

	const dark = $derived(mode.current === 'dark');

	/** A listed world's card shows its preview at the shape the server draws it (D70, D101). */
	const PREVIEW_ASPECT = '2 / 1';

	const cards = $derived([
		dark ? mapDark : mapLight,
		dark ? inkMapDark : inkMapLight,
		dark ? climateDark45 : climateLight45,
		dark ? inkDarkMiddle : inkLightMiddle,
		dark ? climateDark8 : climateLight8,
		dark ? climateDark58 : climateLight58,
	]);

	const H2 = 'text-2xl font-semibold tracking-tight';
</script>

<svelte:head>
	<title>Gallery · {SITE.name}</title>
</svelte:head>

<section class="{SITE_COLUMN} flex flex-col gap-6 pt-16 sm:pt-24">
	<h1 class="text-5xl leading-none font-semibold tracking-tight sm:text-7xl">Gallery</h1>
	<p class="text-fg max-w-2xl text-lg leading-relaxed text-pretty">
		Worlds people have made in MapKiln and chosen to share. Open one to look around it. Sign in to vote for the ones you like.
	</p>
</section>

<div class="{SITE_COLUMN} flex flex-col gap-10 py-16">
	<TodoNote>
		Hot and New, as a switch above the cards: Hot ranks by votes against how long a world has been listed, as Hacker News
		does; New by when it was listed (D86; M6b).
	</TodoNote>

	<ul class="grid gap-x-6 gap-y-10 md:grid-cols-2 xl:grid-cols-3" aria-label="Listed worlds">
		{#each cards as src, i (i)}
			<li class="flex flex-col gap-3">
				<img {src} alt="" class="block w-full rounded-md border object-cover {TODO_FRAME}" style:aspect-ratio={PREVIEW_ASPECT} loading="lazy" decoding="async" />
				<div class="flex items-start justify-between gap-4">
					<div class="flex min-w-0 flex-col gap-1">
						<TodoNote inline class="truncate text-lg font-semibold">World name</TodoNote>
						<TodoNote inline class="line-clamp-2 text-sm">The description its owner wrote when listing it.</TodoNote>
						<span class="text-danger-text mt-1 flex items-center gap-2 text-sm">
							<span class="border-danger size-6 rounded-full border border-dashed" aria-hidden="true"></span>
							Owner name
						</span>
					</div>
					<TodoNote inline class="shrink-0 text-sm">0 votes</TodoNote>
				</div>
			</li>
		{/each}
	</ul>

	<TodoNote>
		Each card (D86, D91, D101): the world's preview drawn on the server, its name and description, its owner's display name and
		avatar with a staff or founder mark, and its votes, with an upvote for people signed in (one each, taken back by pressing
		again, none on a world you are a member of). A card opens the world's live read-only view at its own address. Until
		launch, 10 to 20 worlds made by staff (D94).
	</TodoNote>

	<section aria-labelledby="listing" class="grid gap-6 border-t pt-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
		<h2 id="listing" class={H2}>Listing a world</h2>
		<div class="flex flex-col gap-4">
			<p class="text-fg text-lg leading-relaxed text-pretty">
				Any world you own can be listed here from its share settings. Listing shows the whole world to everyone who opens it,
				with your display name beside it, and you can take it out of the gallery at any time. You keep every right to your map.
			</p>
			<TodoNote>
				Flags: anyone signed in can flag a listed world once, with a reason, which queues it for review (D86, D92). Comments,
				search, tags and public profiles wait (DEFERRED).
			</TodoNote>
		</div>
	</section>
</div>
