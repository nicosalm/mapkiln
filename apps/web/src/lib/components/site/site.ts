/** Where the worlds kept in this browser are listed (PLAN D98); the site's home is its landing page. */
export const WORLDS_PATH = '/worlds';
export const GALLERY_PATH = '/gallery';

/**
 * The site's pages that show the same to everyone and are made to be found (PLAN D94): the sitemap
 * names them, and of the site's own pages only these may be listed by a search engine.
 */
export const PUBLIC_PAGES = ['/', GALLERY_PATH, '/pricing', '/about'] as const;

/**
 * The column every site page sets its content in, which the footer keeps to as well: about as
 * wide as TigerBeetle's site sets its own (PLAN D105).
 */
export const SITE_COLUMN = 'mx-auto w-full max-w-7xl px-6';

/**
 * The landing page's own Start drawing: while it is on screen the header leaves out its copy of
 * the button, so the first screen offers one.
 */
export const HERO_START_ID = 'hero-start';

export interface SiteLink {
	label: string;
	/** Where the page is; a page planned and not yet built has none, and shows as plain text. */
	href?: string;
	/** Another site's page, opened in a new tab. */
	external?: boolean;
}

/** The pages the bar over every page links to, one's own first (PLAN D115). */
export const SITE_NAV: readonly (SiteLink & { href: string })[] = [
	{ label: 'Your worlds', href: WORLDS_PATH },
	{ label: 'Gallery', href: GALLERY_PATH },
	{ label: 'Pricing', href: '/pricing' },
];

/** A labelled column of the footer's links: Product, Help, Community, Legal. */
export interface SiteLinkGroup {
	label: string;
	links: readonly SiteLink[];
}

/**
 * The site's pages, as the footer lists them in labelled columns (PLAN D98, D105). A page that
 * does not exist yet stands in its column as plain text, dimmed; giving it an `href` when it
 * lands makes it a link.
 */
export const SITE_LINK_GROUPS: readonly SiteLinkGroup[] = [
	{
		label: 'Product',
		links: [
			{ label: 'Your worlds', href: WORLDS_PATH },
			{ label: 'Gallery', href: GALLERY_PATH },
			{ label: 'Pricing', href: '/pricing' },
			{ label: 'Changelog' },
			{ label: 'About', href: '/about' },
		],
	},
	{ label: 'Help', links: [{ label: 'Help' }, { label: 'Contact' }] },
	{ label: 'Community', links: [{ label: 'Discord' }, { label: 'GitHub' }] },
	{
		label: 'Legal',
		links: [{ label: 'Terms' }, { label: 'Privacy' }, { label: 'Copyright' }, { label: 'License' }],
	},
];
