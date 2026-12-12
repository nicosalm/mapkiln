import { SITE_COLUMN } from '../components/site/site';

/**
 * What floats over the map or a recording: the readouts over the canvas and a video's controls
 * (the site's header is solid, PLAN D105). What
 * lies behind shows through it, blurred, so it reads as one material wherever it is.
 */
export const FROSTED = 'bg-surface/75 backdrop-blur-md';

/**
 * The editor's panels and dialogs share one frame (World settings set it): a raised card, a header
 * bar of a small bold title and a close button over a rule, and a padded body whose groups are
 * headed in `EYEBROW` and set apart by space, not rules.
 */
export const PANEL = 'bg-surface-raised flex flex-col overflow-hidden rounded-lg border shadow-md';
/**
 * Where a panel stands over the map: down the right, clear of the zoom controls, and over the
 * map, which comes after it in the page so that the Tab key reaches the panel first.
 */
export const PANEL_DOCK = 'absolute top-3 right-3 bottom-16 z-10 w-72';
/** Where the tools stand over the map: halfway down the left, in the room above the scale bar. */
export const TOOLS_DOCK = 'absolute top-3 bottom-16 left-3';
/**
 * A dialog that grows and shrinks with what is chosen in it stands from a fixed top and no taller
 * than the window, its body scrolling: what was just pressed stays under the pointer, and nothing
 * of it runs past a short window's edge. A dialog of one size stands in the window's middle.
 */
export const DIALOG_FROM_TOP = 'top-[10dvh] max-h-[80dvh] translate-y-0';
export const PANEL_HEADER = 'flex items-center justify-between border-b py-1 pr-1 pl-3';
export const PANEL_TITLE = 'text-sm font-semibold';
export const PANEL_BODY = 'flex flex-col gap-5 overflow-y-auto p-3';
/**
 * A control that cannot be pressed now and says why in its tooltip (`aria-disabled`): the pointer
 * and the keyboard still reach it, which they do not a disabled one, so its tooltip can be read.
 */
export const UNAVAILABLE = 'aria-disabled:cursor-not-allowed aria-disabled:opacity-50';
/**
 * A menu opened from a small button is as wide as its longest item, where it would otherwise take
 * the button's width and wrap each item over two lines.
 */
export const MENU_WIDTH = 'w-max';

/**
 * Every bar's band, the editor's and the one over every other page (PLAN D115): one ground and
 * one height, so the rule under a bar stands where it stood on the page before.
 */
export const BAR_BAND = 'bg-surface shrink-0 border-b';
export const BAR_HEIGHT = 'h-12';
/** Where what stays put as a page scrolls stands, and where a jump to a section stops: under the bar, a page's gap below it. */
export const BELOW_BAR = 'top-18';
export const BELOW_BAR_SCROLL = 'scroll-mt-18';
/** A signed-in page's column, the site's own (so its edges are the bar's): its groups and panels, a little apart. */
export const PAGE_COLUMN = `${SITE_COLUMN} flex flex-col gap-4 py-6`;
/** A long page in sections: their list down the left where there is room for it, and what they hold in a reading column. */
export const SECTIONED = 'lg:grid lg:grid-cols-[11rem_minmax(0,48rem)] lg:items-start lg:gap-x-12';
/**
 * World cards in rows, as many across as fit at a card's least width, so a card is about one size
 * whatever stands beside the rows.
 */
export const WORLD_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3';
/**
 * A signed-in page's panel: the editor's frame, raised, its title in a bar over a rule. The body is
 * set at the editor's size, secondary lines a size smaller.
 */
export const PAGE_PANEL = 'bg-surface-raised flex flex-col rounded-lg border shadow-sm';
export const PAGE_PANEL_HEADER =
	'flex h-10 shrink-0 items-center justify-between gap-3 border-b px-4';
export const PAGE_PANEL_BODY = 'flex flex-col gap-5 p-4 text-sm';
