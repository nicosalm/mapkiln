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
	import { SUPPORTER_PRICE } from '#lib/billing/prices.js';
	import Busy from '#lib/components/busy.svelte';
	import FeatureTabs, { type Feature } from '#lib/components/landing/feature-tabs.svelte';
	import HeroMap from '#lib/components/landing/hero-map.svelte';
	import LoopVideo from '#lib/components/landing/loop-video.svelte';
	import PagedView from '#lib/components/landing/paged-view.svelte';
	import {
		CLIMATE_LATITUDES,
		recordingOf,
		SHOWN_STYLES,
		SLIDE,
		SLIDE_RECORDING,
		slidePicture,
	} from '#lib/components/landing/pictures.js';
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
	import type { Picture } from '#lib/read-ahead.js';
	import { LINK_CARD, PRICE_PANEL } from '#lib/styles/surfaces.js';
	import { SITE_HEADING as H2, SITE_TEXT as LEDE, SITE_HERO, TEXT_LINK } from '#lib/styles/type.js';
	import { shownScheme } from '#lib/theme/scheme.js';
	import { START_AHEAD, startDrawing, starting } from '#lib/worlds/start-drawing.svelte.js';
	import { START_LABELS } from '#lib/worlds/start-labels.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	const scheme = $derived(shownScheme());

	/** How wide a slide is drawn: two thirds of the column beside the list, or else the whole of it. */
	const PANEL_SIZES = '(min-width: 80rem) 49rem, (min-width: 64rem) 62vw, calc(100vw - 3rem)';

	/** What the climate view shows at each of its latitudes. */
	const AT_LATITUDE: Record<(typeof CLIMATE_LATITUDES)[number], string> = {
		5: 'forest and full rivers in the Badlands, and desert in the rain shadow of the mountains',
		30: 'dry grassland in the Badlands, a wider desert beyond the mountains, and rivers running low',
		75: 'snow over the land and the trees, and sea ice breaking into floes along the coast',
	};
	/** Off the tour the climate view opens at its coldest latitude, the last. */
	const CLIMATE_START = CLIMATE_LATITUDES.length - 1;
	const climate = $derived(
		CLIMATE_LATITUDES.map((degrees) => ({
			id: String(degrees),
			label: `${degrees}°`,
			picture: slidePicture(`climate-${degrees}`, scheme, PANEL_SIZES),
			alt: `Ishar and the Badlands at ${degrees}° north: ${AT_LATITUDE[degrees]}.`,
		})),
	);
	const STYLE_NAMES: Record<(typeof SHOWN_STYLES)[number], { name: string; typeface: string }> = {
		atlas: { name: 'Atlas', typeface: 'Sans' },
		ink: { name: 'Ink', typeface: 'Hand-lettered' },
		parchment: { name: 'Parchment', typeface: 'Serif' },
		canvas: { name: 'Canvas', typeface: '1979' },
	};
	const styles = $derived(
		SHOWN_STYLES.map((id) => {
			const { name, typeface } = STYLE_NAMES[id];
			return {
				id,
				label: name,
				picture: slidePicture(`styles-${id}`, scheme, PANEL_SIZES),
				alt: `Caledor in the ${name} style, its names set in ${typeface}: ranges, forest, farmland, lakes, towns, roads and borders.`,
			};
		}),
	);

	type FeatureId = 'realms' | 'styles' | 'rivers' | 'climate' | 'details' | 'sharing';
	/** The features shown by one picture that stands still. */
	const STILLS: Partial<Record<FeatureId, { picture: 'realms' | 'details'; alt: string }>> = {
		realms: {
			picture: 'realms',
			alt: 'Six realms of the World of Aldria from afar, in the Canvas style: Brokvar, Caledor, Elturon, Monserrat, Ishar and Badlands, each with its flag over its name.',
		},
		details: {
			picture: 'details',
			alt: 'Caledor’s Details open over the map: its flag, a gold lion on red and white bars; its history, its arms and its dangers, with links to the places they name; and its facts, a capital, a government and a demonym among them.',
		},
	};
	const FEATURES: readonly Feature<FeatureId>[] = [
		{
			id: 'realms',
			label: 'Realms',
			heading: 'Establish realms and their heraldry.',
			lingers: 'look',
			text: 'Claim land for a realm, or annex it from a neighbor. Borders run along nearby rivers and shift when a river changes course. Raise a flag over each realm and emblazon it with unique heraldry.',
		},
		{
			id: 'styles',
			label: 'Styles',
			heading: 'Switch a world between Atlas, Ink, Parchment and Canvas.',
			text: 'Atlas renders the map in natural color, Ink in pen and wash, Parchment in sepia on aged paper, and Canvas in ink and brushed paint. Set the names in one of four typefaces, Sans, Serif, Hand-lettered or 1979.',
		},
		{
			id: 'rivers',
			label: 'Rivers',
			heading: 'Rivers are simulated from wind, rainfall and terrain.',
			text: 'Wind carries moisture inland and drops it as rain on windward slopes, leaving a rain shadow beyond each range. Rain runs downhill and gathers into rivers that carve their own valleys. The drainage is recomputed with every change to the terrain or shift in the wind.',
		},
		{
			id: 'climate',
			label: 'Climate',
			heading: 'Climate changes with latitude.',
			text: 'In the north country, seas, lakes and rivers freeze over and snow blankets the tundra. Deserts lie along the thirtieth parallel, where rivers run low. Near the equator, they run full through rainforest.',
		},
		{
			id: 'details',
			label: 'Details',
			heading: 'Create a living world.',
			lingers: 'read',
			text: 'Keep a gazetteer of your world, with a history for any town, forest or realm. Record a town’s founding and population, and a realm’s capital, government and demonym. Point at a place on the map to read its entry.',
		},
		{
			id: 'sharing',
			label: 'Sharing',
			heading: 'Share a world as you build it.',
			text: 'March the party down a road or sail a fleet into port, and your players will see it move. All they need is a link. Other mapmakers can edit the world with you, and everyone sees each change as it is made.',
		},
	];
	/** What each slide may open at: Climate at its first stop on the tour, and at its last off it. */
	function firstPictures(id: FeatureId): Picture[] {
		if (id === 'climate') return [climate.at(0), climate.at(CLIMATE_START)].flatMap((stop) => stop?.picture ?? []);
		if (id === 'styles') return styles.slice(0, 1).map((stop) => stop.picture);
		if (id === 'rivers' || id === 'sharing') return [{ src: recordingOf(id, scheme).firstFrame }];
		return [slidePicture(id, scheme, PANEL_SIZES)];
	}
	/** What each recording shows. */
	const RECORDED = {
		rivers:
			'The brush follows a river down to its mouth and paints a range across it. The river turns aside, and the brush follows it to its new mouth, at Myraxus.',
		sharing:
			'Three people in one world, seen by one of them, who draws a road from Lightview to Terrasburg and plants a wood. Alex picks up a party of adventurers at Terrasburg, marches it down the new road to Tarin Village and then sails a fleet into Kirador. Maya raises a range on an island, plants it with trees and names it Gull Island.',
	};
	let chosen = $state<FeatureId>('realms');

	const CAPTION = 'text-fg-muted text-sm';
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

<SiteBand tone="raised" dots class="grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:gap-14">
	<div class="flex flex-col gap-5">
		<h1 class={SITE_HERO}>{SITE.tagline}</h1>
		<!-- The summary is also the search result and the link preview, so the sentence after it stays on this page. -->
		<p class="{LEDE} sm:text-lg">
			{PUBLIC_PAGE_WORDS[HOME_PATH].summary} Then carve the land into realms, settle their towns and lay the roads between them.
		</p>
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
	<FeatureTabs features={FEATURES} bind:chosen label="What MapKiln does" {firstPictures}>
		{#snippet panel(id, tour)}
			{@const still = STILLS[id]}
			{#if still}
				<img
					{...slidePicture(still.picture, scheme, PANEL_SIZES)}
					alt={still.alt}
					width={SLIDE.widthPx}
					height={SLIDE.heightPx}
					class="absolute inset-0 size-full object-cover"
					decoding="async"
				/>
			{:else if id === 'climate'}
				<PagedView stops={climate} name="Latitude" start={CLIMATE_START} width={SLIDE.widthPx} height={SLIDE.heightPx} {tour} />
			{:else if id === 'styles'}
				<PagedView stops={styles} name="Style" width={SLIDE.widthPx} height={SLIDE.heightPx} {tour} />
			{:else if id === 'rivers' || id === 'sharing'}
				{#key id}
					<LoopVideo
						eager
						recording={recordingOf(id, scheme)}
						width={SLIDE_RECORDING.widthPx}
						height={SLIDE_RECORDING.heightPx}
						label={RECORDED[id]}
						{tour}
						class="h-full"
					/>
				{/key}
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
		<p class="{LEDE} max-sm:hidden">Begin with an empty sea, or with a generated continent to reshape.</p>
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
