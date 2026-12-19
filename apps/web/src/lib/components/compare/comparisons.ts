// What each comparison page says (PLAN D132): how each tool makes a map, the two side by side row
// by row, when to choose either, and where each fact about the other tool was read. MapKiln's
// side is read from the tiers, styles and sizes the app itself holds, so it cannot drift from
// them; the other tool's is as its own pages said on the day they were checked. A row the other
// tool's pages say nothing of is left out of its table rather than guessed.
import { STYLE_PACKS } from '@map/packs';
import { TIER_ENTITLEMENTS } from '../../account/limits';
import { SUPPORTER_PRICE } from '../../billing/prices';
import { COMPARED, type ComparedProduct } from './compared';

export const ROWS = [
	{ id: 'made', label: 'Map making' },
	{ id: 'rivers', label: 'Rivers' },
	{ id: 'names', label: 'Names' },
	{ id: 'styles', label: 'Styles' },
	{ id: 'together', label: 'Collaboration' },
	{ id: 'sharing', label: 'Sharing' },
	{ id: 'runsOn', label: 'Platforms' },
	{ id: 'kept', label: 'Storage' },
	{ id: 'export', label: 'Export' },
	{ id: 'price', label: 'Pricing' },
	{ id: 'commercial', label: 'Commercial use' },
	{ id: 'scale', label: 'Map types' },
	{ id: 'art', label: 'Assets' },
] as const;
export type RowId = (typeof ROWS)[number]['id'];

export interface Source {
	label: string;
	url: string;
}

export interface Comparison {
	product: ComparedProduct;
	/** The other tool's home page, its first source. */
	site: string;
	/** The day its pages were read, as `2026-12-19`. */
	checkedOn: string;
	/** How the other tool makes a map, as a paragraph or two. */
	how: readonly string[];
	/** The other tool's side of each row its pages speak to. */
	rows: Partial<Record<RowId, string>>;
	chooseThem: readonly string[];
	chooseMapKiln: readonly string[];
	sources: readonly Source[];
}

/** Pixels in a K, as an export's size is sold. */
const PX_PER_K = 1024;
const FREE = TIER_ENTITLEMENTS.free;
const SUPPORTER = TIER_ENTITLEMENTS.supporter;
const sizeOf = (px: number | null) => (px === null ? 'any size' : `${px / PX_PER_K}K`);
/** Lists set as the site's sentences set theirs, with no comma before the last. */
const LIST_LOCALE = 'en-GB';
const all = new Intl.ListFormat(LIST_LOCALE, { style: 'long', type: 'conjunction' });
const any = new Intl.ListFormat(LIST_LOCALE, { style: 'long', type: 'disjunction' });
const STYLE_NAMES = STYLE_PACKS.map((style) => style.name);

/** How MapKiln makes a map, beside each other tool's. */
export const MAPKILN_HOW: readonly string[] = [
	'MapKiln is a map editor that works out the land from what you paint. Paint the rough shape of an island and a range across it, and MapKiln draws the coast, lifts and shades the mountains, and runs rivers down from them to the sea.',
	'When the land changes, the rest follows. Paint a range across a river and the river finds a new course. Move the world toward the pole and its forests turn to spruce.',
];

export const MAPKILN_ROWS: Record<RowId, string> = {
	made: 'Paint the land, mountain ranges, forests and realms. MapKiln draws the coast, relief, rivers and borders from them.',
	rivers: 'Derived from rainfall and terrain, and rerouted when the land changes.',
	names:
		'Placed automatically along rivers, across seas and beside towns, without overlaps. Any name can be moved by hand.',
	styles: `${all.format(STYLE_NAMES)}, switchable at any time.`,
	together: `Real-time editing, with up to ${FREE.maxEditors} editors per world, or ${SUPPORTER.maxEditors} with Supporter.`,
	sharing: 'View-only links that need no account, and a public gallery.',
	runsOn:
		'Web browser on a computer, with a mouse or pen. Editing carries on without a connection once the editor is open. On phones, the gallery only.',
	kept: `In the browser without an account. With one, ${FREE.maxWorlds} cloud worlds, or ${SUPPORTER.maxWorlds} with Supporter. Any world can be exported as a backup file.`,
	export: `PNG up to ${sizeOf(FREE.exportPngPx)}. With Supporter, PNG up to ${sizeOf(SUPPORTER.exportPngPx)} and SVG.`,
	price: `Free, or Supporter at ${SUPPORTER_PRICE.month} a month or ${SUPPORTER_PRICE.year} a year.`,
	commercial: 'With Supporter. Exports made while subscribed stay licensed.',
	scale: 'Regions and continents.',
	art: 'No stamps or custom art. Terrain, forests and rivers are drawn by MapKiln.',
};

const product = (path: ComparedProduct['path']) => {
	const found = COMPARED.find((candidate) => candidate.path === path);
	if (!found) throw new Error(`No compared product at ${path}`);
	return found;
};

const INKARNATE_HELP = 'https://help.inkarnate.com/articles';

export const INKARNATE: Comparison = {
	product: product('/compare/inkarnate'),
	site: 'https://inkarnate.com/',
	checkedOn: '2026-12-19',
	how: [
		'Inkarnate is a map painter in the browser. You shape the land with its Land tool, paint it with textures, and place each tree, mountain, river and building from a library of hand-drawn art.',
		'Everything on the map is placed by you, so you control every part of the picture. Besides world maps, it makes battle maps, towns and interiors.',
	],
	rows: {
		made: 'Shape the land with the Land tool, then paint textures with brushes and place stamps from the art library.',
		rivers: 'Drawn by hand with the Line tool, as a stamped or colored stroke.',
		names: 'Placed by hand with the Text tool.',
		styles: 'Nine official styles, including Fantasy World, Parchment World and Watercolor Cities.',
		together: 'One owner per map. Others can view published maps, and clone them on paid plans.',
		sharing:
			'Published maps get a link and appear on your profile. Staff feature some on the Explore page.',
		runsOn: 'Web browser, with an internet connection.',
		kept: 'In Inkarnate’s cloud: 3 maps on the free plan, 100 on Creator and unlimited on Studio.',
		export:
			'JPEG, PNG and WebP up to 2K free, 8K on Creator and 16K on Studio. Files for virtual tabletops.',
		price: 'Free, or paid plans billed monthly or yearly.',
		commercial: 'With Studio. Exports made while subscribed stay licensed.',
		scale: 'World and regional maps, towns, battle maps, interiors and scenes.',
		art: 'Over 25,000 art assets. Custom art uploads on Creator and Studio.',
	},
	chooseThem: [
		'You want to place every tree, mountain and building yourself, from a large art library.',
		'You make battle maps, towns or interiors. MapKiln maps regions and continents.',
		'You want to add your own art to the map.',
		`You need an image larger than ${sizeOf(SUPPORTER.exportPngPx)}.`,
	],
	chooseMapKiln: [
		'You want the coast, rivers and relief drawn for you, and updated as the land changes.',
		'You want to edit a map with others at the same time.',
		'You want to switch a finished map to another style.',
		'You need the map as an SVG.',
	],
	sources: [
		{ label: 'Inkarnate', url: 'https://inkarnate.com/' },
		{ label: 'FAQ: plans and limits', url: 'https://inkarnate.com/faq' },
		{ label: 'Land tool', url: `${INKARNATE_HELP}/3883631-land-tool` },
		{ label: 'Line and shape tools', url: `${INKARNATE_HELP}/3822773-line-and-shape-tools` },
		{ label: 'Official styles', url: `${INKARNATE_HELP}/1317639-official-styles` },
		{ label: 'Publishing your maps', url: `${INKARNATE_HELP}/0086595-publishing-your-maps` },
		{ label: 'Cloning', url: `${INKARNATE_HELP}/2415049-cloning` },
		{ label: 'Export', url: `${INKARNATE_HELP}/8519002-export` },
		{ label: 'Commercial license', url: `${INKARNATE_HELP}/4991747-commercial-license` },
	],
};

export const WONDERDRAFT: Comparison = {
	product: product('/compare/wonderdraft'),
	site: 'https://wonderdraft.net/',
	checkedOn: '2026-12-19',
	how: [
		'Wonderdraft is a desktop app for drawing world maps by hand. You brush the land or generate it, and Wonderdraft finishes the coastline. Then you paint groups of tree and mountain symbols, draw rivers and roads, and add labels from presets.',
		'It runs offline on your own computer, and you buy it once.',
	],
	rows: {
		made: 'Brush or generate the land, and Wonderdraft finishes the coastline. Then paint trees and mountains as symbols, and draw rivers and roads.',
		rivers: 'Drawn by hand.',
		names: 'Placed by hand, from label presets.',
		styles: 'Built-in themes.',
		runsOn:
			'Desktop app, with no internet needed. Its listed requirements name Windows 10 and Ubuntu.',
		kept: 'On your own computer.',
		export: 'Maps from 512 to 8,192 pixels on a side.',
		price: '$29.99, paid once, with no subscription.',
		commercial: 'Included, with no separate license.',
		scale: 'World and regional maps. Dungeondraft, by the same developer, makes battle maps.',
		art: 'Built-in symbols for trees, mountains and more. Paid packs of buildings, ships and creatures.',
	},
	chooseThem: [
		'You want an app on your own computer that never needs a connection.',
		'You would rather pay once than subscribe for commercial use.',
		'You want to place mountains and forests as symbols, a group at a time.',
	],
	chooseMapKiln: [
		'You want rivers and relief drawn from the land, and updated as it changes.',
		'You want names placed for you along rivers, across seas and beside towns.',
		'You want to edit a world with others, or open it on any computer with nothing to install.',
		'You want to start for free.',
	],
	sources: [{ label: 'Wonderdraft', url: 'https://wonderdraft.net/' }],
};

const AZGAAR_REPOSITORY = 'https://github.com/Azgaar/Fantasy-Map-Generator';

export const AZGAAR: Comparison = {
	product: product('/compare/azgaar'),
	site: 'https://azgaar.github.io/Fantasy-Map-Generator/',
	checkedOn: '2026-12-19',
	how: [
		'Azgaar’s Fantasy Map Generator builds a whole world at once: its heightmap, rivers, biomes, states, provinces, cultures, religions, towns and routes, each with names.',
		'You start from the generated world and change it with its editors, which gives you a detailed world to build on.',
	],
	rows: {
		made: 'Generate a whole world, then change it with editors for the heightmap, rivers, routes, states and more.',
		rivers: 'Generated with the world, and changed in the River editor.',
		names: 'Generated for towns, states and cultures, and changed by hand.',
		runsOn:
			'Web browser, an installed web app that works offline, or desktop builds for Windows, macOS and Linux. Its Q&A says phones are not supported.',
		kept: 'A map file on your computer, the browser’s storage, or Dropbox.',
		export:
			'SVG, PNG and JPEG up to 8 times the screen size, tiles for large images, GeoJSON and JSON.',
		price: 'Free and open source under the MIT license, supported on Patreon.',
		commercial:
			'Allowed, with no credit required. Some included fonts and icons have their own licenses.',
		scale: 'Whole worlds, with states, provinces, cultures, religions and towns.',
	},
	chooseThem: [
		'You want a whole world generated for you, with its states, cultures and religions, to start from.',
		'You want the map’s data as GeoJSON or JSON, for use in other tools.',
		'You want an open-source tool, free for commercial use.',
	],
	chooseMapKiln: [
		'You have a world in mind and want to draw it yourself, with the coast, rivers and relief drawn as you paint.',
		'You want to edit a world with others at the same time.',
		`You want to switch a finished map between ${any.format(STYLE_NAMES)}.`,
	],
	sources: [
		{
			label: 'Azgaar’s Fantasy Map Generator',
			url: 'https://azgaar.github.io/Fantasy-Map-Generator/',
		},
		{ label: 'Repository and README', url: AZGAAR_REPOSITORY },
		{ label: 'License', url: `${AZGAAR_REPOSITORY}/blob/master/LICENSE` },
		{ label: 'Q&A', url: `${AZGAAR_REPOSITORY}/wiki/Q&A` },
		{ label: 'Policy', url: `${AZGAAR_REPOSITORY}/wiki/Policy` },
		{ label: 'Releases', url: `${AZGAAR_REPOSITORY}/releases` },
	],
};

export const COMPARISONS: readonly Comparison[] = [INKARNATE, WONDERDRAFT, AZGAAR];
