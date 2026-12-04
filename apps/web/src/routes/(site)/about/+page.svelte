<!--
	About MapKiln (PLAN D98, D110), drawn for R1's scope: why it exists, how a map follows from what
	is painted, what it leaves out, how it runs, what it promises about money (D90) and who makes
	it. About is Nico's to write (D96): the red notes mark his parts, and the rest is a draft.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { mode } from 'mode-watcher';
	import inkDarkHalf from '#lib/assets/about/ink-map-dark-1296.webp';
	import inkDark from '#lib/assets/about/ink-map-dark-2592.webp';
	import inkLightHalf from '#lib/assets/about/ink-map-light-1296.webp';
	import inkLight from '#lib/assets/about/ink-map-light-2592.webp';
	import nicoHalf from '#lib/assets/about/nico-480.webp';
	import nico from '#lib/assets/about/nico-960.webp';
	import Ember from '#lib/components/brand/ember.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import { TODO_FRAME } from '#lib/components/site/todo.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';

	const dark = $derived(mode.current === 'dark');

	/** The mascot beside the title: screen pixels to each of its own. */
	const MASCOT_PIXEL_PX = 6;
	const MAP = { widthPx: 2591, heightPx: 1509, halfPx: 1296, sizes: '(min-width: 64rem) 44rem, 100vw' };
	const PORTRAIT = { sizePx: 960, halfPx: 480, sizes: '(min-width: 48rem) 24rem, 100vw' };

	/** PLAN D90, in the words a buyer would use. */
	const PROMISES = [
		'You own your maps. Listing one in the gallery gives no one else any right to it.',
		'Prices show what is charged, yearly first. Cancelling is one click in the app, and a reminder comes before each yearly renewal.',
		'Any purchase, the founder lifetime included, is refunded if you ask within 30 days.',
		'If a paid plan lapses or you step down a tier, every world you have stays editable.',
		'What you export under a commercial license stays licensed for good.',
		'The founder offer runs once, to a real deadline and a real count, and is never sold again.',
		'If MapKiln ever closes, you get 90 days of notice, and export keeps working throughout.',
	];

	const H2 = 'text-3xl font-semibold tracking-tight text-balance sm:text-4xl';
	const TEXT = 'text-fg text-lg leading-relaxed text-pretty';
	const ROW = 'grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16';
</script>

<svelte:head>
	<title>About · {SITE.name}</title>
</svelte:head>

<section class="{SITE_COLUMN} grid items-end gap-10 pt-16 sm:pt-24 lg:grid-cols-[minmax(0,1fr)_auto]">
	<div class="flex max-w-3xl flex-col gap-6">
		<h1 class="text-5xl leading-none font-semibold tracking-tight sm:text-7xl">About MapKiln</h1>
		<TodoNote class="text-base">
			Nico: why MapKiln exists, in your own words. The landing page carries a short version of this; here it can run to a few
			paragraphs.
		</TodoNote>
	</div>
	<div class="hidden flex-col items-center pr-10 sm:flex" aria-hidden="true">
		<Ember pixelPx={MASCOT_PIXEL_PX} />
		<div class="bg-border h-px w-40"></div>
	</div>
</section>

<div class="{SITE_COLUMN} flex flex-col gap-28 py-24">
	<section aria-labelledby="follows" class="grid items-center gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
		<img
			srcset="{dark ? inkDarkHalf : inkLightHalf} {MAP.halfPx}w, {dark ? inkDark : inkLight} {MAP.widthPx}w"
			src={dark ? inkDark : inkLight}
			sizes={MAP.sizes}
			width={MAP.widthPx}
			height={MAP.heightPx}
			alt="An archipelago in the Ink style: a pale coast, shaded ranges, rivers, realm borders and names."
			class="block h-auto w-full rounded-md {TODO_FRAME}"
			decoding="async"
		/>
		<div class="flex flex-col gap-5">
			<h2 id="follows" class={H2}>Most of a map follows from the rest.</h2>
			<p class={TEXT}>
				Once you know where the mountains are, you know roughly where the rivers run. Once the rivers are in, a border that
				follows one is decided too.
			</p>
			<p class={TEXT}>
				MapKiln does that part. You decide where the land, the ranges and the realms go, and what everything is called. It
				works out the rivers, the borders, the roads and where each name fits, and keeps them right when you change your mind.
			</p>
		</div>
	</section>

	<section aria-labelledby="leaves-out" class={ROW}>
		<h2 id="leaves-out" class={H2}>What it leaves out.</h2>
		<div class="flex flex-col gap-5">
			<p class={TEXT}>
				Visits to these pages are counted on MapKiln's own server, with no cookie, and nothing in the editor is counted. Email
				goes out only when something happened to you, such as a sign-in code or a renewal coming up, and anything else waits
				for you to opt in.
			</p>
			<p class={TEXT}>A tool that isn't finished isn't shown.</p>
		</div>
	</section>

	<section aria-labelledby="runs" class={ROW}>
		<h2 id="runs" class={H2}>How it runs.</h2>
		<div class="flex flex-col gap-5">
			<p class={TEXT}>
				MapKiln works out the map on your own computer. The server only keeps each world's strokes and names and passes edits
				between the people working on it, which keeps MapKiln cheap to run and quick to open.
			</p>
			<p class={TEXT}>
				Your worlds open at once and keep working offline. When you are back online, they catch up with everyone else's
				changes.
			</p>
			<p class={TEXT}>
				Several people can edit one world at once, and a link lets anyone view it without an account. Only a world's owner ever
				pays. The people editing or viewing it never do.
			</p>
		</div>
	</section>

	<section aria-labelledby="money" class={ROW}>
		<h2 id="money" class={H2}>What I promise about money.</h2>
		<ul class="flex flex-col gap-4">
			{#each PROMISES as promise (promise)}
				<li class={TEXT}>{promise}</li>
			{/each}
			<li><TodoNote>Nico: first person here ("What I promise") or "MapKiln promises". The wording follows PLAN D90.</TodoNote></li>
		</ul>
	</section>

	<section aria-labelledby="who" class="grid items-start gap-10 md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] md:gap-16">
		<img
			srcset="{nicoHalf} {PORTRAIT.halfPx}w, {nico} {PORTRAIT.sizePx}w"
			src={nico}
			sizes={PORTRAIT.sizes}
			width={PORTRAIT.sizePx}
			height={PORTRAIT.sizePx}
			alt="Nico Salm"
			class="block aspect-square h-auto w-full max-w-sm rounded-md object-cover"
			loading="lazy"
			decoding="async"
		/>
		<div class="flex max-w-2xl flex-col gap-5">
			<h2 id="who" class={H2}>Nico Salm</h2>
			<TodoNote class="text-base">
				Nico: your own words here. The current draft: “I'm a software engineer, and I've been making maps since I was young.
				MapKiln is my own project.”
			</TodoNote>
			<p class={TEXT}>
				Write to <TodoNote inline>the support address (D93)</TodoNote>, or find other mapmakers on
				<TodoNote inline>the Discord (D93)</TodoNote>.
			</p>
		</div>
	</section>
</div>
