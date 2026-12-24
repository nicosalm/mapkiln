/**
 * The editor's small uppercase label over a group of controls (an eyebrow; the site uses none, PLAN D108), spaced out so its capitals
 * read at that size. Its color is set where it is used: muted over strong items, strong over
 * muted links.
 */
export const EYEBROW = 'text-xs font-medium tracking-widest uppercase';

/** What a field of a form is called, over it or beside it, and the quiet line under it that says more. */
export const FIELD_LABEL = 'text-sm font-medium';
export const FIELD_HINT = 'text-fg-muted text-xs';

/**
 * A page of the site's name, at a size a step over the working pages' (PLAN D131), and the landing
 * page's headline a step over that: the one heading that introduces the product.
 */
export const SITE_TITLE = 'text-4xl leading-tight font-semibold tracking-tight text-balance';
export const SITE_HERO = 'text-5xl leading-none font-semibold tracking-tight text-balance';
/** A section's heading on a page of the site, a step under the page's name, and the running text under it (PLAN D108, D131). */
export const SITE_HEADING = 'text-2xl font-semibold tracking-tight text-balance';
export const SITE_TEXT = 'text-fg text-base leading-relaxed text-pretty';
/** A link in running text on a page of the site, underlined so it reads as one among the words. */
export const TEXT_LINK =
	'text-fg focus-visible:ring-focus-ring/50 rounded-sm font-medium underline decoration-1 underline-offset-4 outline-none focus-visible:ring-3';
