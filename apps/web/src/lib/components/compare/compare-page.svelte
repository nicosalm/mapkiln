<!--
	A comparison of MapKiln with another map maker (PLAN D132), in the site's bands: what the page
	compares and when it was checked; how each makes a map, beside a recording of MapKiln at work;
	the two side by side, row by row; when to choose either; and the other tool's pages each fact
	was read from. Its copy is a draft under PLAN D96.
-->
<script lang="ts">
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import { SITE } from '@map/shared';
	import { PAGE_CARD } from '../../styles/surfaces.js';
	import { SITE_HEADING as H2, SITE_TITLE, SITE_TEXT as TEXT } from '../../styles/type.js';
	import { shownScheme } from '../../theme/scheme.js';
	import { startDrawing, starting } from '../../worlds/start-drawing.svelte.js';
	import Busy from '../busy.svelte';
	import LoopVideo from '../landing/loop-video.svelte';
	import { RIVER_RECORDING } from '../landing/pictures.js';
	import { GALLERY_PATH, PRICING_PATH, PUBLIC_PAGE_WORDS } from '../site/site.js';
	import SiteBand from '../site/site-band.svelte';
	import TodoNote from '../site/todo-note.svelte';
	import { Button } from '../ui/button/index.js';
	import { COMPARED } from './compared.js';
	import { type Comparison, MAPKILN_HOW, MAPKILN_ROWS, ROWS } from './comparisons.js';

	let { comparison }: { comparison: Comparison } = $props();

	const product = $derived(comparison.product);
	const rows = $derived(ROWS.filter((row) => comparison.rows[row.id] !== undefined));
	const others = $derived(COMPARED.filter((other) => other.path !== product.path));
	const scheme = $derived(shownScheme());

	const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
	const checked = $derived(DAY.format(new Date(comparison.checkedOn)));
	const NEW_TAB = '(opens in a new tab)';

	/** The recording as it was made, the river turning aside for a range. */
	const RIVER = { widthPx: 1100, heightPx: 600 };
	const RIVER_LABEL =
		'A range is painted across the River Belrien, and the river and the streams around it find new courses through the higher ground.';

	const BAND = 'py-12';
	const LINK =
		'text-fg focus-visible:ring-focus-ring/50 rounded-sm underline decoration-1 underline-offset-4 outline-none focus-visible:ring-3';
	/** A tile's name in a bar over its rows, as Help's tiles are headed. */
	const TILE_HEAD = 'bg-surface border-b px-4 py-2 text-sm font-semibold';
	/**
	 * The table's rows: three columns from a small screen up, and on a phone the row's name over its
	 * two cells. Laid out as a grid of the table's own elements, which keeps their roles.
	 */
	const TABLE_ROW = 'grid grid-cols-2 gap-x-6 gap-y-1 border-b px-4 py-2.5 last:border-b-0 sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)]';
	const CHOICE_CARD = `${PAGE_CARD} flex flex-col gap-4 p-5`;
	const CHOICES = 'text-fg flex list-disc flex-col gap-2 pl-5 leading-relaxed marker:text-fg-muted';
</script>

<SiteBand tone="raised" dots class="flex flex-col gap-3 py-10">
	<h1 class={SITE_TITLE}>{PUBLIC_PAGE_WORDS[product.path].name}</h1>
	<p class="{TEXT} max-w-2xl">{product.summary}</p>
	<p class="text-fg-muted text-sm">
		Last checked <time datetime={comparison.checkedOn}>{checked}</time>.
	</p>
	<TodoNote class="max-w-2xl">Draft for Nico’s read (PLAN D96). Each fact about {product.name} is linked under Sources.</TodoNote>
</SiteBand>

<SiteBand labelledBy="how" class="{BAND} grid items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
	<div class="flex flex-col gap-6">
		<h2 id="how" class={H2}>How maps are made</h2>
		<section aria-labelledby="how-them" class="flex flex-col gap-2">
			<h3 id="how-them" class="font-semibold">{product.name}</h3>
			{#each comparison.how as paragraph (paragraph)}<p class={TEXT}>{paragraph}</p>{/each}
		</section>
		<section aria-labelledby="how-mapkiln" class="flex flex-col gap-2">
			<h3 id="how-mapkiln" class="font-semibold">{SITE.name}</h3>
			{#each MAPKILN_HOW as paragraph (paragraph)}<p class={TEXT}>{paragraph}</p>{/each}
		</section>
	</div>
	<LoopVideo
		recording={RIVER_RECORDING[scheme]}
		width={RIVER.widthPx}
		height={RIVER.heightPx}
		label={RIVER_LABEL}
		class="{PAGE_CARD} overflow-hidden"
	/>
</SiteBand>

<SiteBand tone="raised" labelledBy="side" class="{BAND} flex flex-col gap-5">
	<h2 id="side" class={H2}>Features</h2>
	<table aria-labelledby="side" class="{PAGE_CARD} block overflow-hidden text-left text-sm">
		<thead class="block">
			<tr class="{TILE_HEAD} {TABLE_ROW} py-2">
				<th scope="col" class="max-sm:hidden"><span class="sr-only">Feature</span></th>
				<th scope="col">{SITE.name}</th>
				<th scope="col">{product.short}</th>
			</tr>
		</thead>
		<tbody class="block">
			{#each rows as row (row.id)}
				<tr class={TABLE_ROW}>
					<th scope="row" class="text-fg-muted font-medium max-sm:col-span-2">{row.label}</th>
					<td class="text-pretty">{MAPKILN_ROWS[row.id]}</td>
					<td class="text-pretty">{comparison.rows[row.id]}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</SiteBand>

<SiteBand labelledBy="choose" class="{BAND} flex flex-col gap-5">
	<h2 id="choose" class={H2}>Which to choose</h2>
	<div class="grid gap-4 md:grid-cols-2">
		<section aria-labelledby="choose-them" class={CHOICE_CARD}>
			<h3 id="choose-them" class="text-lg font-semibold">Choose {product.short} if</h3>
			<ul class={CHOICES}>
				{#each comparison.chooseThem as reason (reason)}<li>{reason}</li>{/each}
			</ul>
		</section>
		<section aria-labelledby="choose-mapkiln" class={CHOICE_CARD}>
			<h3 id="choose-mapkiln" class="text-lg font-semibold">Choose {SITE.name} if</h3>
			<ul class={CHOICES}>
				{#each comparison.chooseMapKiln as reason (reason)}<li>{reason}</li>{/each}
			</ul>
			<!-- A phone is led to the gallery, as on the landing page: the editor needs a larger screen. -->
			<div class="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 pt-2 font-sans">
				<Button onclick={() => startDrawing()} class="max-sm:hidden">
					{#if starting.now === 'blank'}<Busy>Starting</Busy>{:else}Start drawing{/if}
				</Button>
				<Button href={GALLERY_PATH} class="sm:hidden">Browse the gallery</Button>
				<a href={PRICING_PATH} class={LINK}>See pricing</a>
			</div>
		</section>
	</div>
</SiteBand>

<SiteBand tone="raised" labelledBy="sources" class="{BAND} grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-12">
	<h2 id="sources" class={H2}>Sources</h2>
	<div class="flex flex-col gap-4">
		<p class={TEXT}>
			{SITE.name} is not affiliated with {product.name}.
		</p>
		<ul class="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
			{#each comparison.sources as source (source.url)}
				<li>
					<a href={source.url} target="_blank" rel="noopener noreferrer" class="{LINK} inline-flex items-center gap-0.5">
						{source.label}<ArrowUpRightIcon class="size-3" /><span class="sr-only">{NEW_TAB}</span>
					</a>
				</li>
			{/each}
		</ul>
		<nav aria-labelledby="others" class="flex flex-col gap-2 pt-2">
			<h3 id="others" class="font-semibold">Other comparisons</h3>
			<ul class="flex flex-wrap gap-x-6 gap-y-2">
				{#each others as other (other.path)}
					<li><a href={other.path} class={LINK}>{PUBLIC_PAGE_WORDS[other.path].name}</a></li>
				{/each}
			</ul>
		</nav>
	</div>
</SiteBand>
