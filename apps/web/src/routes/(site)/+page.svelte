<!--
	The landing page (PLAN D98, D109, D131), drawn for R1's scope and kept short, in four bands: the
	hero; what MapKiln does, chosen from a list with a real render or a recording of the editor
	beside it; the gallery; the plans with the way to start. Its copy is a draft under PLAN D96; the
	red notes mark what is still to come and are removed before launch.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import inkDarkMiddle from '#lib/assets/landing/ink-dark-middle.webp';
	import inkLightMiddle from '#lib/assets/landing/ink-light-middle.webp';
	import Busy from '#lib/components/busy.svelte';
	import FeatureTabs, { type Feature } from '#lib/components/landing/feature-tabs.svelte';
	import LatitudeView from '#lib/components/landing/latitude-view.svelte';
	import LoopVideo from '#lib/components/landing/loop-video.svelte';
	import {
		ARCHIPELAGO,
		archipelagoPicture,
		CLIMATE,
		climatePicture,
		EDITOR_RECORDING,
		PRINT,
		printPicture,
		RIVER_RECORDING,
		SHARING_RECORDING,
	} from '#lib/components/landing/pictures.js';
	import MapWindow from '#lib/components/site/map-window.svelte';
	import { GALLERY_PATH, HERO_START_ID, HOME_PATH, PRICING_PATH, PUBLIC_PAGE_WORDS, pageTitle } from '#lib/components/site/site.js';
	import SiteBand from '#lib/components/site/site-band.svelte';
	import { TODO_FRAME } from '#lib/components/site/todo.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { PAGE_CARD, PRICE_PANEL } from '#lib/styles/surfaces.js';
	import { SITE_HEADING as H2, SITE_TEXT as LEDE, SITE_HERO } from '#lib/styles/type.js';
	import { shownScheme } from '#lib/theme/scheme.js';
	import { startDrawing, starting } from '#lib/worlds/start-drawing.svelte.js';

	const scheme = $derived(shownScheme());
	const dark = $derived(scheme === 'dark');

	/** The editor as recorded, 1.75 times as fast as it was drawn. */
	const EDITOR = { widthPx: 1280, heightPx: 800 };
	const RIVER = { widthPx: 1100, heightPx: 600 };
	const INK = { widthPx: 1710, heightPx: 958 };
	/** The latitude the climate view opens at: the coldest of its three. */
	const CLIMATE_START = 58;
	const GALLERY_ASPECT = '4 / 3';

	/** The pictures beside the list of features take two thirds of the column. */
	const PANEL_SIZES = '(min-width: 80rem) 48rem, (min-width: 64rem) 62vw, 100vw';
	const QUARTER_SIZES = '(min-width: 64rem) 19rem, 50vw';

	/** What the climate view shows at each of its latitudes. */
	const LATITUDES = [
		[8, 'broadleaf forest and no snow on the range'],
		[45, 'temperate forest and snow on the highest peaks'],
		[58, 'spruce forest and the range under snow'],
	] as const;
	const climate = $derived(
		LATITUDES.map(([degrees, what]) => ({
			degrees,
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
	let styleShown = $state<(typeof STYLES)[number]>(STYLES[0]);
	const print = $derived(printPicture(scheme, PANEL_SIZES));
	const gallery = $derived([
		archipelagoPicture('atlas', scheme, QUARTER_SIZES),
		archipelagoPicture('ink', scheme, QUARTER_SIZES),
		climatePicture(8, scheme, QUARTER_SIZES),
		climatePicture(58, scheme, QUARTER_SIZES),
	]);
	/** What a print may be exported as, read off under its picture. */
	const PRINT_READOUTS = ['PNG up to 8K', 'SVG'];

	type FeatureId = 'rivers' | 'names' | 'climate' | 'styles' | 'export' | 'sharing';
	const FEATURES: readonly Feature<FeatureId>[] = [
		{
			id: 'rivers',
			label: 'Rivers',
			heading: 'Paint a range across a river and the river finds a new course.',
			text: 'Rain falls on the land and runs downhill to the sea. Raise ground in its way and the water turns aside, or cuts a gorge where there is no other way through.',
		},
		{
			id: 'names',
			label: 'Names',
			heading: 'Click a place and type its name.',
			text: "MapKiln sets each name to the shape of what it names, so a river's name follows the river and a sea's name curves across the water. Names stay clear of each other as you add more, and you can drag any of them where you want it.",
		},
		{
			id: 'climate',
			label: 'Climate',
			heading: 'Move a world toward the pole and its forests turn to spruce.',
			text: 'Latitude sets how warm and wet the land is. In the cold, snow lies on the high ground and ice forms on the sea. Near the equator the trees grow broad, flat crowns.',
		},
		{
			id: 'styles',
			label: 'Styles',
			heading: 'Switch a world between Atlas, Ink, Parchment and Canvas at any time.',
			text: 'A style changes how the map is drawn and nothing else. Your strokes, names and settings stay as they are.',
		},
		{
			id: 'export',
			label: 'Export',
			heading: 'Print it at up to 8K, or export it as an SVG.',
			text: "Add a frame, the world's name, a north arrow and a scale bar if you want them.",
		},
		{
			id: 'sharing',
			label: 'Sharing',
			heading: 'Invite others to edit a world with you.',
			text: "Everyone sees each change as it is made. Share a link and anyone can look at the map without an account. Only a world's owner ever pays. Editors and viewers never do.",
		},
	];
	let chosen = $state<FeatureId>('rivers');

	const TEXT_LINK = 'text-fg focus-visible:ring-focus-ring/50 rounded-sm font-medium underline decoration-1 underline-offset-4 outline-none focus-visible:ring-3';
	const CAPTION = 'text-fg-muted text-sm';
	/** A recording or the climate view on its tile. */
	const TILE = `${PAGE_CARD} overflow-hidden`;
	const BAND = 'py-16';
	/** A plan's card leads to the plans on Pricing: its name's link stretches over the whole card, as a gallery card's does. */
	const PLANS_HREF = `${PRICING_PATH}#plans`;
	const PLAN_CARD = `${PAGE_CARD} hover:border-fg-muted relative flex flex-col gap-3 p-5 transition-colors`;
	const STRETCHED = 'outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-focus-ring/50';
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
			<Button id={HERO_START_ID} size="lg" onclick={() => startDrawing()} class="max-sm:hidden">
				{#if starting.now === 'blank'}<Busy>Starting</Busy>{:else}Start drawing{/if}
			</Button>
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
			recording={EDITOR_RECORDING[scheme]}
			eager
			width={EDITOR.widthPx}
			height={EDITOR.heightPx}
			label="The MapKiln editor: an outline of land is painted and becomes an island with a coast, rivers and relief, then a range, a lake and a forest are added."
			class="{TILE} {TODO_FRAME}"
		/>
		<TodoNote>Stand-in recording. At launch this is the editor itself, open in a guest world (PLAN D94).</TodoNote>
	</figure>
</SiteBand>

<SiteBand labelledBy="what" class={BAND}>
	<h2 id="what" class="sr-only">What MapKiln does</h2>
	<FeatureTabs features={FEATURES} bind:chosen label="What MapKiln does">
		{#snippet panel(id)}
			{#if id === 'rivers'}
				<LoopVideo
					recording={RIVER_RECORDING[scheme]}
					width={RIVER.widthPx}
					height={RIVER.heightPx}
					label="A range is painted across the River Belrien, and the river and the streams around it find new courses through the higher ground."
					class="{TILE} {TODO_FRAME}"
				/>
			{:else if id === 'names'}
				<MapWindow title="Style: Ink">
					<img
						src={dark ? inkDarkMiddle : inkLightMiddle}
						alt="A lakeside country in the Ink style, its towns, lake, river, roads and forest named, no name over another."
						width={INK.widthPx}
						height={INK.heightPx}
						class="block h-auto w-full"
						decoding="async"
					/>
				</MapWindow>
			{:else if id === 'climate'}
				<div class="{TILE} p-2">
					<LatitudeView stops={climate} start={CLIMATE_START} width={CLIMATE.widthPx} height={CLIMATE.heightPx} />
				</div>
			{:else if id === 'styles'}
				<div class="flex flex-col gap-3">
					<ToggleGroup.Root
						type="single"
						value={styleShown.id}
						onValueChange={(value) => (styleShown = STYLES.find((style) => style.id === value) ?? styleShown)}
						variant="outline"
						aria-label="Style"
						class="self-start font-sans"
					>
						{#each STYLES as style (style.id)}
							<ToggleGroup.Item value={style.id}>{style.name}</ToggleGroup.Item>
						{/each}
					</ToggleGroup.Root>
					<MapWindow title="Style: {styleShown.name}">
						<img
							{...archipelagoPicture(styleShown.id, scheme, PANEL_SIZES)}
							alt="Elturon and its neighbors in the {styleShown.name} style: ranges, forest, towns, roads and borders."
							width={ARCHIPELAGO.widthPx}
							height={ARCHIPELAGO.heightPx}
							class="block h-auto w-full"
							decoding="async"
						/>
					</MapWindow>
				</div>
			{:else if id === 'export'}
				<MapWindow title="Style: Parchment" readouts={PRINT_READOUTS}>
					<img
						{...print}
						alt="An island world printed in the Parchment style, with a frame, its name, a north arrow and a scale bar."
						width={PRINT.widthPx}
						height={PRINT.heightPx}
						class="block h-auto w-full"
						decoding="async"
					/>
				</MapWindow>
			{:else}
				<LoopVideo
					recording={SHARING_RECORDING[scheme]}
					width={EDITOR.widthPx}
					height={EDITOR.heightPx}
					label="Three people in one world: Nico extends an island and plants a forest on it while Alex paints a new island stroke by stroke and raises a range on it, and Maya, who may only view, follows along."
					class={TILE}
				/>
			{/if}
		{/snippet}
	</FeatureTabs>
</SiteBand>

<SiteBand tone="raised" labelledBy="gallery" class="{BAND} flex flex-col gap-6">
	<div class="flex flex-wrap items-baseline justify-between gap-4">
		<h2 id="gallery" class={H2}>Community favorites</h2>
		<a href={GALLERY_PATH} class={TEXT_LINK}>Browse the gallery</a>
	</div>
	<!-- Drawn as the gallery draws its cards, in the interface's face. -->
	<ul class="grid grid-cols-2 gap-4 font-sans lg:grid-cols-4">
		{#each gallery as picture, i (i)}
			<li class="{TILE} flex flex-col">
				<img {...picture} alt="" class="block w-full border-b object-cover" style:aspect-ratio={GALLERY_ASPECT} loading="lazy" decoding="async" />
				<div class="flex flex-col gap-1 p-3">
					<TodoNote inline class="text-sm font-medium">World name</TodoNote>
					<TodoNote inline class="text-xs">by Author</TodoNote>
				</div>
			</li>
		{/each}
	</ul>
	<TodoNote>The gallery's top listed worlds, their cards rendered on the server (D86, D101). Until launch, staff worlds (D94).</TodoNote>
</SiteBand>

<SiteBand dots labelledBy="pricing" class="{BAND} grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
	<div class="flex flex-col items-start gap-5">
		<h2 id="pricing" class={H2}>MapKiln is free to use.</h2>
		<p class={LEDE}>
			The free tier has every tool, style and typeface, and gives you three slots for cloud worlds. The Supporter tier helps pay
			for our infrastructure and raises the cap to 50 worlds. Try MapKiln now with a blank world or a generated starter
			continent.
		</p>
		<!-- Left off a phone, where no world can be started. -->
		<div class="flex flex-wrap items-center gap-3 max-sm:hidden">
			<Button onclick={() => startDrawing()}>
				{#if starting.now === 'blank'}<Busy>Starting</Busy>{:else}Start drawing{/if}
			</Button>
			<Button variant="outline" onclick={() => startDrawing('starter')}>
				{#if starting.now === 'starter'}<Busy>Starting</Busy>{:else}Generate a Starter continent{/if}
			</Button>
		</div>
	</div>
	<div class="grid content-start gap-4 font-sans sm:grid-cols-2">
		<section aria-labelledby="free-plan" class={PLAN_CARD}>
			<h3 id="free-plan" class="font-semibold"><a href={PLANS_HREF} class={STRETCHED}>Free</a></h3>
			<p class={PRICE_PANEL}><span class="text-2xl font-semibold">$0</span></p>
			<p class="text-fg-muted text-sm">Access to 3 cloud worlds with up to two editors each, and 4K PNG export.</p>
		</section>
		<section aria-labelledby="supporter-plan" class={PLAN_CARD}>
			<h3 id="supporter-plan" class="font-semibold"><a href={PLANS_HREF} class={STRETCHED}>Supporter</a></h3>
			<p class={PRICE_PANEL}><span><span class="text-2xl font-semibold">$2.99</span> <span class="text-fg-muted text-sm">a month</span></span></p>
			<p class="text-fg-muted text-sm">
				Create 50 cloud worlds with up to ten editors each, plus SVG and 8K PNG export.
			</p>
		</section>
	</div>
</SiteBand>
