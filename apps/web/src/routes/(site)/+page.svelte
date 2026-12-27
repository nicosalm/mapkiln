<!--
	The landing page (PLAN D98, D109, D131), drawn for R1's scope and kept short, in four bands: the
	hero; what MapKiln does, chosen from a list with a real render or a recording of the editor
	beside it; the gallery; the plans with the way to start. Its copy is a draft under PLAN D96; the
	red notes mark what is still to come and are removed before launch.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { largestPng, TIER_ENTITLEMENTS } from '#lib/account/limits.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import inkDarkMiddle from '#lib/assets/landing/ink-dark-middle.webp';
	import inkLightMiddle from '#lib/assets/landing/ink-light-middle.webp';
	import { SUPPORTER_PRICE } from '#lib/billing/prices.js';
	import Busy from '#lib/components/busy.svelte';
	import FeatureTabs, { type Feature } from '#lib/components/landing/feature-tabs.svelte';
	import HeroMap from '#lib/components/landing/hero-map.svelte';
	import LoopVideo from '#lib/components/landing/loop-video.svelte';
	import PagedView from '#lib/components/landing/paged-view.svelte';
	import {
		ARCHIPELAGO,
		archipelagoPicture,
		CLIMATE,
		climatePicture,
		DETAILS,
		detailsPicture,
		RIVER_RECORDING,
		SHARING_RECORDING,
	} from '#lib/components/landing/pictures.js';
	import MapWindow from '#lib/components/site/map-window.svelte';
	import {
		GALLERY_PATH,
		HOME_PATH,
		OWN_START_ID,
		PRICING_PATH,
		PUBLIC_PAGE_WORDS,
		pageTitle,
	} from '#lib/components/site/site.js';
	import SiteBand from '#lib/components/site/site-band.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import type { Favorite } from '#lib/gallery/favorites.js';
	import { cardVote } from '#lib/gallery/gallery.js';
	import GalleryCard from '#lib/gallery/gallery-card.svelte';
	import { LINK_CARD, PAGE_CARD, PRICE_PANEL } from '#lib/styles/surfaces.js';
	import { SITE_HEADING as H2, SITE_TEXT as LEDE, SITE_HERO, TEXT_LINK } from '#lib/styles/type.js';
	import { shownScheme } from '#lib/theme/scheme.js';
	import { START_AHEAD, startDrawing, starting } from '#lib/worlds/start-drawing.svelte.js';
	import { START_LABELS } from '#lib/worlds/start-labels.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	const scheme = $derived(shownScheme());
	const dark = $derived(scheme === 'dark');

	/** The editor as recorded, 1.75 times as fast as it was drawn. */
	const EDITOR = { widthPx: 1280, heightPx: 800 };
	const RIVER = { widthPx: 1100, heightPx: 600 };
	const INK = { widthPx: 1710, heightPx: 958 };

	/** The pictures beside the list of features take two thirds of the column. */
	const PANEL_SIZES = '(min-width: 80rem) 48rem, (min-width: 64rem) 62vw, 100vw';

	/** What the climate view shows at each of its latitudes. */
	const LATITUDES = [
		[8, 'broadleaf forest and no snow on the range'],
		[45, 'temperate forest and snow on the highest peaks'],
		[65, 'snow over the north and the high ground, spruce forest in the south'],
	] as const;
	/** Off the tour the climate view opens at its coldest latitude, the last. */
	const CLIMATE_START = LATITUDES.length - 1;
	const climate = $derived(
		LATITUDES.map(([degrees, what]) => ({
			id: String(degrees),
			label: `${degrees}°`,
			picture: climatePicture(degrees, scheme, PANEL_SIZES),
			alt: `The same country at ${degrees}° north: ${what}.`,
		})),
	);
	const STYLES = [
		{ id: 'atlas', name: 'Atlas' },
		{ id: 'ink', name: 'Ink' },
		{ id: 'parchment', name: 'Parchment' },
		{ id: 'canvas', name: 'Canvas' },
	] as const;
	const styles = $derived(
		STYLES.map(({ id, name }) => ({
			id,
			label: name,
			picture: archipelagoPicture(id, scheme, PANEL_SIZES),
			alt: `Elturon and its neighbors in the ${name} style: ranges, forest, towns, roads and borders.`,
		})),
	);
	const details = $derived(detailsPicture(scheme, PANEL_SIZES));

	type FeatureId = 'rivers' | 'names' | 'climate' | 'styles' | 'details' | 'sharing';
	const FEATURES: readonly Feature<FeatureId>[] = [
		{
			id: 'rivers',
			label: 'Rivers',
			heading: 'Rivers are simulated from wind, rainfall and terrain.',
			text: 'Wind carries moisture inland and drops it as rain on windward slopes, leaving a rain shadow beyond each range. Rain runs downhill and gathers into rivers that carve their own valleys. The drainage is recomputed with every change to the terrain or shift in the wind.',
		},
		{
			id: 'names',
			label: 'Names',
			heading: 'Name anything on the map.',
			lingers: true,
			text: "Names are positioned automatically. A river’s name winds along its course, a range’s runs along its length, and a lake’s or a forest’s sits inside it. Drag or resize any name to place it yourself.",
		},
		{
			id: 'climate',
			label: 'Climate',
			heading: 'Climate changes with latitude.',
			text: 'Up north, seas, lakes and rivers freeze over and snow blankets the frozen tundra. Rivers run full in the wet belts, near the equator and around 60°, and run low in the dry belts near 30°. Forests turn from broad, tropical trees near the equator to dense, snowy spruce toward the poles.',
		},
		{
			id: 'styles',
			label: 'Styles',
			heading: 'Switch a world between Atlas, Ink, Parchment and Canvas.',
			text: 'Atlas renders the map in natural color, Ink in pen and wash, Parchment in sepia on aged paper, and Canvas in ink and brushed paint. Switch styles with no changes to your underlying world.',
		},
		{
			id: 'details',
			label: 'Details',
			heading: 'Create a living world.',
			lingers: true,
			text: 'Open a town, a forest or a realm and write its history. Each kind of place has its own fields, like population and ruler for a city. Add fields of your own. Set a town as part of a realm, and the realm lists it. Point at a place on the map to see its description and facts.',
		},
		{
			id: 'sharing',
			label: 'Sharing',
			heading: 'Share a world as you build it.',
			text: 'A game master can send players a link and keep editing while they watch. Every stroke appears for everyone as it is painted, and no account is needed to view. Invite collaborators to edit a world with you, or browse finished worlds in the Worlds gallery.',
			link: { label: 'Worlds gallery', href: GALLERY_PATH },
		},
	];
	let chosen = $state<FeatureId>('rivers');

	const CAPTION = 'text-fg-muted text-sm';
	/** A recording or a gallery card on its tile. */
	const TILE = `${PAGE_CARD} overflow-hidden`;
	/** A map filling its window. */
	const FILLS = 'absolute inset-0 size-full object-cover';
	const BAND = 'py-16';
	/** A plan's card leads to the plans on Pricing: its name's link stretches over the whole card, as a gallery card's does. */
	const PLANS_HREF = `${PRICING_PATH}#plans`;
	const PLAN_CARD = `${LINK_CARD} flex flex-col gap-3 p-4`;
	const { free, supporter } = TIER_ENTITLEMENTS;
	const STRETCHED = 'outline-none after:absolute after:inset-0';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{pageTitle(HOME_PATH)}</title>
</svelte:head>

<SiteBand tone="raised" dots class="grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
	<div class="flex flex-col gap-5">
		<h1 class={SITE_HERO}>{SITE.tagline}</h1>
		<p class="{LEDE} sm:text-lg">{PUBLIC_PAGE_WORDS[HOME_PATH].summary}</p>
		<!-- A phone is led to the gallery (PLAN D94): the editor needs a larger screen, and worlds are viewed by touch. -->
		<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
			<Button id={OWN_START_ID} size="lg" {...START_AHEAD} onclick={() => startDrawing()} class="max-sm:hidden">
				{#if starting.now === 'blank'}<Busy>Starting</Busy>{:else}Start drawing{/if}
			</Button>
			<Button href={GALLERY_PATH} size="lg" class="sm:hidden">Browse the gallery</Button>
			<a href={GALLERY_PATH} class="{TEXT_LINK} max-sm:hidden">Browse the gallery</a>
		</div>
		<p class="{CAPTION} max-sm:hidden">MapKiln is free, and you can start without an account.</p>
	</div>
	<HeroMap />
</SiteBand>

<SiteBand labelledBy="what" class={BAND}>
	<h2 id="what" class="sr-only">What MapKiln does</h2>
	<FeatureTabs features={FEATURES} bind:chosen label="What MapKiln does">
		{#snippet panel(id, tour)}
			{#if id === 'rivers'}
				<LoopVideo
					recording={RIVER_RECORDING[scheme]}
					width={RIVER.widthPx}
					height={RIVER.heightPx}
					label="A range is painted across the River Belrien, and the river and the streams around it find new courses through the higher ground."
					{tour}
					class="{TILE} h-full"
				/>
			{:else if id === 'names'}
				<MapWindow title="Style: Ink">
					<img
						src={dark ? inkDarkMiddle : inkLightMiddle}
						alt="A lakeside country in the Ink style, its towns, lake, river, roads and forest named, no name over another."
						width={INK.widthPx}
						height={INK.heightPx}
						class={FILLS}
						decoding="async"
					/>
				</MapWindow>
			{:else if id === 'climate'}
				<PagedView stops={climate} name="Latitude" start={CLIMATE_START} width={CLIMATE.widthPx} height={CLIMATE.heightPx} {tour} />
			{:else if id === 'styles'}
				<PagedView stops={styles} name="Style" width={ARCHIPELAGO.widthPx} height={ARCHIPELAGO.heightPx} {tour} />
			{:else if id === 'details'}
				<div class="{TILE} h-full">
					<img
						{...details}
						alt="The editor with Terrasburg’s Details open beside the Outline: a description with headings, a list and links to Caledor, Quinlain, The Hinterlands and Brokvar, and its facts, Part of Caledor among them."
						width={DETAILS.widthPx}
						height={DETAILS.heightPx}
						class="block size-full object-cover"
						decoding="async"
					/>
				</div>
			{:else}
				<LoopVideo
					recording={SHARING_RECORDING[scheme]}
					width={EDITOR.widthPx}
					height={EDITOR.heightPx}
					label="Three people in one world: one extends an island and plants a forest on it while Alex paints a new island stroke by stroke and raises a range on it, and Maya, who may only view, follows along."
					{tour}
					class="{TILE} h-full"
				/>
			{/if}
		{/snippet}
	</FeatureTabs>
</SiteBand>

{#snippet communityFavorites(favorites: readonly Favorite[])}
	<SiteBand tone="raised" labelledBy="gallery" class="{BAND} flex flex-col gap-6">
		<div class="flex flex-wrap items-baseline justify-between gap-4">
			<h2 id="gallery" class={H2}>Community favorites</h2>
			<a href={GALLERY_PATH} class={TEXT_LINK}>Browse the gallery</a>
		</div>
		<ul class="grid grid-cols-2 gap-4 lg:grid-cols-4">
			{#each favorites as { card, mark } (card.id)}
				<GalleryCard {card} {mark} signInHref={signInHref(page.url)} vote={cardVote(card.id)} />
			{/each}
		</ul>
	</SiteBand>
{/snippet}

{#await data.favorites then favorites}
	{#if favorites.length > 0}{@render communityFavorites(favorites)}{/if}
{/await}

<SiteBand dots labelledBy="pricing" class="{BAND} grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
	<div class="flex flex-col items-start gap-5">
		<h2 id="pricing" class={H2}>MapKiln is free to use.</h2>
		<p class={LEDE}>
			The Free plan includes every tool, style and typeface. The Supporter plan helps pay for our infrastructure and
			supports development.
		</p>
		<!-- Left off a phone, where no world can be started. -->
		<div class="flex flex-wrap items-center gap-3 max-sm:hidden">
			<Button {...START_AHEAD} onclick={() => startDrawing()}>
				{#if starting.now === 'blank'}<Busy>Starting</Busy>{:else}Start drawing{/if}
			</Button>
			<Button variant="outline" {...START_AHEAD} onclick={() => startDrawing('starter')}>
				{#if starting.now === 'starter'}<Busy>Starting</Busy>{:else}{START_LABELS.starter}{/if}
			</Button>
		</div>
	</div>
	<div class="grid content-start gap-4 font-sans sm:grid-cols-2">
		<section aria-labelledby="free-plan" class={PLAN_CARD}>
			<h3 id="free-plan" class="font-semibold"><a href={PLANS_HREF} data-card-link class={STRETCHED}>Free</a></h3>
			<p class="{PRICE_PANEL} justify-center"><span class="text-2xl font-semibold">$0</span></p>
			<p class="text-fg-muted text-sm">{free.maxWorlds} cloud worlds with up to {free.maxEditors} editors each, {largestPng(free)} PNG export, and personal use.</p>
		</section>
		<section aria-labelledby="supporter-plan" class={PLAN_CARD}>
			<h3 id="supporter-plan" class="font-semibold"><a href={PLANS_HREF} data-card-link class={STRETCHED}>Supporter</a></h3>
			<p class="{PRICE_PANEL} justify-center"><span><span class="text-2xl font-semibold">{SUPPORTER_PRICE.month}</span> <span class="text-fg-muted text-sm">a month</span></span></p>
			<p class="text-fg-muted text-sm">
				{supporter.maxWorlds} cloud worlds with up to {supporter.maxEditors} editors each, {largestPng(supporter)} PNG and SVG export, and commercial use.
			</p>
		</section>
	</div>
</SiteBand>
