import { SITE } from '@map/shared';
import { TIER_ENTITLEMENTS } from '../../account/limits';
import type { SupportKind } from '../../support/support';

/** The site's home, its landing page (PLAN D98). */
export const HOME_PATH = '/';
/** Where the worlds kept in this browser are listed (PLAN D98). */
export const WORLDS_PATH = '/worlds';
/**
 * Where the editor fits the screen, as Tailwind's `sm` says it in the pages' markup: narrower, on
 * a phone, the site offers no world to start, and a world opens to be viewed by touch (PLAN D94).
 */
export const EDITOR_FITS_QUERY = '(min-width: 40rem)';
export const GALLERY_PATH = '/gallery';
export const PRICING_PATH = '/pricing';
/** The changelog is the repository's releases; the site's own address for it leads there. */
export const CHANGELOG_URL = `${SITE.repository}/releases`;
/** Opens a letter to support in the reader's own mail. */
export const SUPPORT_HREF = `mailto:${SITE.support}`;
export const ABOUT_PATH = '/about';
/** The admin area, its pages under it (PLAN D43). */
export const ADMIN_PATH = '/admin';
export const ACCOUNT_PATH = '/account';
export const CHANGELOG_PATH = '/changelog';
/** The site's own address for its Discord, which leads to the invite (`routes/discord`). */
export const DISCORD_PATH = '/discord';

/**
 * Whether a page of the app ends in the site's footer: Your worlds, Account and the admin area,
 * each a page of its own. The editor does not.
 */
export function appPageHasFooter(pathname: string): boolean {
	return (
		pathname === WORLDS_PATH ||
		pathname === ACCOUNT_PATH ||
		pathname === ADMIN_PATH ||
		pathname.startsWith(`${ADMIN_PATH}/`)
	);
}

/**
 * The site's pages that show the same to everyone and are made to be found (PLAN D94): the sitemap
 * names them, and of the site's own pages only these may be listed by a search engine.
 */
export const PUBLIC_PAGES = [
	HOME_PATH,
	GALLERY_PATH,
	PRICING_PATH,
	ABOUT_PATH,
	'/help',
	'/terms',
	'/privacy',
	'/copyright',
	'/license',
] as const;
export type PublicPage = (typeof PUBLIC_PAGES)[number];

/** A public page as a search result or a pasted link's preview shows it (PLAN D116). */
export interface PageWords {
	/** What heads the preview, under the site's name. */
	name: string;
	/** What the page holds, short enough to be shown whole. */
	summary: string;
}

/** The landing page, Pricing and the policies open with their summaries, so each is written once, here. */
export const PUBLIC_PAGE_WORDS: Record<PublicPage, PageWords> = {
	[HOME_PATH]: {
		name: SITE.tagline,
		summary:
			'MapKiln is a map editor for invented worlds and grand campaigns. Paint the rough shape of the land and raise its mountains, and you will see the coast, rivers and relief appear as you work.',
	},
	[GALLERY_PATH]: {
		name: 'Worlds gallery',
		summary:
			'Worlds made in MapKiln that their owners have listed. Open one to pan and zoom the whole map.',
	},
	'/pricing': {
		name: 'Pricing',
		summary: `The Free plan includes every tool, style and typeface, and up to ${TIER_ENTITLEMENTS.free.maxWorlds} cloud worlds. The Supporter plan helps pay for our infrastructure and development, and raises the limit to ${TIER_ENTITLEMENTS.supporter.maxWorlds} cloud worlds.`,
	},
	[ABOUT_PATH]: {
		name: 'About',
		summary: 'Who makes MapKiln and why.',
	},
	'/help': {
		name: 'Help',
		summary:
			'A reference for the MapKiln editor. It covers each tool, names and their Details, Style, world settings, keyboard shortcuts, exporting and sharing.',
	},
	'/terms': {
		name: 'Terms of service',
		summary:
			'The agreement for using MapKiln. It sets out who owns what you make, what you may not post, how paid plans are billed and how an account is closed.',
	},
	'/privacy': {
		name: 'Privacy policy',
		summary:
			'What MapKiln stores about you and why, which services handle it, how long it is kept, and how to export a copy of your data or delete it.',
	},
	'/copyright': {
		name: 'Copyright',
		summary:
			'How to report a world that copies your work, and what to do if yours was taken down by mistake.',
	},
	'/license': {
		name: 'License',
		summary:
			'What you may do with the maps you export from MapKiln. On the free plan they are for personal use. With Supporter you may also sell them or use them in paid work.',
	},
};

/** What stands between the parts of a tab's title. */
const TITLE_SEPARATOR = ' - ';

/** A tab's title: its parts, the most particular first, closed by the site's name. */
export const tabTitle = (...parts: string[]): string => [...parts, SITE.name].join(TITLE_SEPARATOR);

/**
 * A public page's title: the site's name leads on its home and closes every other, but for a page
 * whose name already leads with it.
 */
export function pageTitle(page: PublicPage): string {
	if (page === HOME_PATH) return [SITE.name, SITE.tagline].join(TITLE_SEPARATOR);
	const { name } = PUBLIC_PAGE_WORDS[page];
	return name.startsWith(`${SITE.name} `) ? name : tabTitle(name);
}

/** The public page an address is that of, with a closing slash or without; none for any other. */
export function publicPageOf(pathname: string): PublicPage | undefined {
	const path = pathname === HOME_PATH ? pathname : pathname.replace(/\/$/, '');
	return PUBLIC_PAGES.find((page) => page === path);
}

/**
 * The column every site page sets its content in, which the footer keeps to as well: about as
 * wide as TigerBeetle's site sets its own (PLAN D105).
 */
export const SITE_COLUMN = 'mx-auto w-full max-w-7xl px-6';

/**
 * A page's own Start drawing: while it is on screen the header leaves out its copy of the button,
 * so the first screen offers one.
 */
export const OWN_START_ID = 'own-start';
/** The pages with one. */
export const OWN_START_PAGES: readonly string[] = [HOME_PATH, PRICING_PATH];
/** Pages that ask for one thing, where the header offers no Start drawing beside it. */
export const NO_START_PAGES: readonly string[] = ['/sign-in', '/join'];

export interface SiteLink {
	label: string;
	href: string;
	/** Another site's page, opened in a new tab. */
	external?: boolean;
}

/** An entry that opens a form over the page. */
export interface SiteForm {
	label: string;
	form: SupportKind;
}

/** The pages the bar over every page links to, one's own first (PLAN D115). */
export const SITE_NAV: readonly SiteLink[] = [
	{ label: 'Your worlds', href: WORLDS_PATH },
	{ label: 'Worlds gallery', href: GALLERY_PATH },
	{ label: 'Pricing', href: '/pricing' },
];

/** The colors a map's legend keys the footer's columns by (PLAN D131), as `--legend-*` sets them. */
export const LEGEND_SWATCHES = [
	'bg-legend-1',
	'bg-legend-2',
	'bg-legend-3',
	'bg-legend-4',
] as const;
export type LegendSwatch = (typeof LEGEND_SWATCHES)[number];

/** A labelled column of the footer's links: Product, Help, Community, Legal. */
export interface SiteLinkGroup {
	label: string;
	links: readonly (SiteLink | SiteForm)[];
	/** The column's color in the footer's legend. */
	swatch?: LegendSwatch;
}

/** The site's pages, as the footer lists them in labelled columns (PLAN D98, D105). */
export const SITE_LINK_GROUPS: readonly SiteLinkGroup[] = [
	{
		label: 'Product',
		swatch: 'bg-legend-1',
		links: [
			{ label: 'Your worlds', href: WORLDS_PATH },
			{ label: 'Worlds gallery', href: GALLERY_PATH },
			{ label: 'Pricing', href: '/pricing' },
			{ label: 'Changelog', href: CHANGELOG_URL, external: true },
		],
	},
	{
		label: 'Help',
		swatch: 'bg-legend-2',
		links: [
			{ label: 'Help', href: '/help' },
			{ label: 'Contact', form: 'contact' },
			{ label: 'Feedback', form: 'feedback' },
		],
	},
	{
		label: 'Community',
		swatch: 'bg-legend-3',
		links: [
			{ label: 'About', href: ABOUT_PATH },
			{ label: 'GitHub', href: SITE.repository, external: true },
		],
	},
	{
		label: 'Legal',
		swatch: 'bg-legend-4',
		links: [
			{ label: 'Terms', href: '/terms' },
			{ label: 'Privacy', href: '/privacy' },
			{ label: 'Copyright', href: '/copyright' },
			{ label: 'License', href: '/license' },
		],
	},
];
