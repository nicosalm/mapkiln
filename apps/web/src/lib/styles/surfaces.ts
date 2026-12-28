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
 * headed in `GROUP_HEADING` and set apart by space, not rules.
 */
export const PANEL =
	'bg-surface-raised border-border-strong shadow-float flex flex-col overflow-hidden rounded-lg border';
/**
 * A small card that floats over the map: the tools, the zoom, a tool's options, the bar over a
 * selected name or peak, a notice. A tile, as a panel is, casting the same shadow.
 */
export const FLOAT_CARD = 'bg-surface-raised border-border-strong shadow-float rounded-lg border';
/** The whole of a cut-off text, shown beside the pointer (`clipped-text.svelte`): a float card's surface, at a label's size. */
export const REVEAL =
	'bg-surface-raised border-border-strong shadow-float text-fg rounded-md border px-2 py-1 text-xs';
/**
 * A readout over the map: the scale bar, what is waited for, what the pointer is on, a line
 * measured. What lies behind shows through it (`FROSTED`).
 */
export const READOUT = `${FROSTED} text-fg border-border-strong shadow-foot rounded-md border`;
/**
 * What is chosen or current in a row of joined tiles (`held`, `layout.css`): let into the row,
 * whose foot runs on under it from end to end. By night a well in a bar is as dark as the bar, and
 * its line tells it.
 */
export const HELD_IN_ROW =
	'held:bg-well held:hover:bg-well held:inset-shadow-well dark:held:border-border-strong';
/**
 * What is chosen or current and stands by itself stays held down: let into the surface and off its
 * foot, where a tile at rest stands on one. An option that is on, a button that is pressed, the
 * page or the section one is at.
 */
export const HELD = `${HELD_IN_ROW} held:[--foot-out:0px]`;
/**
 * What stands on a foot and takes the keyboard: its ring runs round the tile and its foot as one
 * shape, in place of the ring every link has (`layout.css`).
 */
export const TILE = 'shadow-foot focus-visible:shadow-foot-focus focus-visible:ring-0';
/** The keyboard on what has no foot: its line is lit, with a glow round it. */
export const FLAT_FOCUS =
	'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-3';
/**
 * A radio button of a form the browser posts itself, so it stays the browser's own input: let in
 * as a field is, and lit with the accent once chosen.
 */
export const RADIO =
	'border-border-strong bg-surface inset-shadow-field checked:border-primary checked:bg-radio-dot focus-visible:ring-ring/50 size-4 shrink-0 cursor-pointer appearance-none rounded-full border outline-none checked:inset-shadow-none focus-visible:ring-3';
/** A card on a page: a tile on its foot. */
export const PAGE_CARD = 'bg-surface-raised border-border-strong shadow-foot rounded-lg border';
/**
 * A card that opens something. Its link carries `data-card-link`: while the keyboard is on it, the
 * ring runs round the whole card and its foot.
 */
export const LINK_CARD = `${PAGE_CARD} hover:border-fg-muted has-[[data-card-link]:focus-visible]:shadow-foot-focus relative transition-colors`;
/**
 * A plan's price on its card (PLAN D131): set into the card's sunken ground, plainly, with no
 * field's border or shadow, so it never reads as something to type in. Tall enough for a price
 * with a second line, so the cards beside one another keep their rows level.
 */
export const PRICE_PANEL = 'bg-surface-sunken flex min-h-20 flex-col rounded-md px-4 py-3';
/**
 * The rows something centered over the top of the map stands in. A tool's options take the
 * first. A notice takes the first too while no options show, and the second, clear of them,
 * while they do: one bar's height and the gap between two cards further down.
 */
export const MAP_TOP_ROW = 'absolute top-3 left-1/2 -translate-x-1/2';
export const MAP_SECOND_ROW = 'absolute top-16 left-1/2 -translate-x-1/2';
/**
 * A strip along the foot of the map, centered in the row between the scale bar and the zoom
 * controls. Panels end above that row. On a canvas narrower than `lg` the row has no room, so
 * the strip spans the canvas one row up.
 */
export const MAP_FOOT_ROW =
	'absolute bottom-3 left-1/2 z-20 w-[min(44rem,calc(100%-32rem))] -translate-x-1/2 max-lg:bottom-16 max-lg:w-[calc(100%-1.5rem)]';
/** The same strip along the head of the map, for what would cover something at the foot. */
export const MAP_HEAD_ROW = `${MAP_TOP_ROW} z-20 w-[min(44rem,calc(100%-32rem))] max-lg:w-[calc(100%-1.5rem)]`;
/**
 * Where a panel stands over the map: down the right, clear of the zoom controls, and over the
 * map, which comes after it in the page so that the Tab key reaches the panel first.
 */
export const PANEL_DOCK = 'absolute top-3 right-3 bottom-16 z-10 w-72';
/**
 * Where a thing's Details stand (PLAN D139): as tall as the dock, one gap from the outline's left
 * edge, and as far in from the canvas's left as the outline stands from its right, so the view
 * is centered on the canvas. `78` is the dock's `right-3`, its `w-72` and a `3` between. On a
 * canvas too narrow for that, they stand over the whole of it, the outline too.
 */
export const DETAILS_DOCK =
	'absolute top-3 right-3 bottom-16 left-3 z-10 flex lg:right-78 lg:left-78';
/** Where the tools stand over the map: down the left, in the room above the scale bar. */
export const TOOLS_DOCK = 'absolute top-3 bottom-16 left-3';
/**
 * Where their column starts in it: half the tallest stage's column over the middle, or at the top
 * where a window is too short for that. It is the same in every stage, so the first tool never moves.
 */
export const TOOLS_FROM = "before:-mb-2 before:h-[calc(50%-16rem)] before:content-['']";
/**
 * A dialog that grows and shrinks with what is chosen in it stands from a fixed top and no taller
 * than the window, its body scrolling: what was just pressed stays under the pointer, and nothing
 * of it runs past a short window's edge. A dialog of one size stands in the window's middle.
 */
export const DIALOG_FROM_TOP = 'top-[10dvh] max-h-[80dvh] translate-y-0';
/**
 * A ghost icon button on a row that lights as a whole: under the pointer its icon darkens, with
 * no fill of its own crowding the row's edge.
 */
export const ROW_ICON =
	'text-fg-muted hover:text-fg hover:bg-transparent dark:hover:bg-transparent';
export const PANEL_HEADER = 'flex items-center justify-between border-b py-1 pr-1 pl-3';
export const PANEL_TITLE = 'text-sm font-semibold';
export const PANEL_BODY = 'flex flex-col gap-8 overflow-y-auto p-3';
/** One group of a panel: its heading, then what is under it. */
export const PANEL_GROUP = 'flex flex-col gap-3';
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
/** What sticks under a bar, flush with its foot. */
export const BAR_HEIGHT_TOP = 'top-12';
/** Where what stays put as a page scrolls stands, and where a jump to a section stops: under the bar, a page's gap below it. */
export const BELOW_BAR = 'top-18';
export const BELOW_BAR_SCROLL = 'scroll-mt-18';
/** Where a jump to a section stops on a narrow page, clear of the bar and the contents' bar under it. */
export const BELOW_CONTENTS_SCROLL = 'max-lg:scroll-mt-28';
/** A signed-in page's column, the site's own (so its edges are the bar's): its groups and panels, a little apart. */
export const PAGE_COLUMN = `${SITE_COLUMN} flex flex-col gap-4 py-6`;
/**
 * World cards in rows, as many across as fit at a card's least width, so a card is about one size
 * whatever stands beside the rows.
 */
export const WORLD_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3';
/**
 * A signed-in page's panel: the editor's frame, raised, its title in a bar over a rule. The body is
 * set at the editor's size, secondary lines a size smaller.
 */
export const PAGE_PANEL = `${PAGE_CARD} flex flex-col`;
export const PAGE_PANEL_HEADER =
	'flex h-10 shrink-0 items-center justify-between gap-3 border-b px-4';
export const PAGE_PANEL_BODY = 'flex flex-col gap-5 p-4 text-sm';
/**
 * A section of settings (`settings-section.svelte`). Wide, its name stands down the left, in a
 * column as wide as a profile's, and its card beside it, a rule over each section but the first.
 * Narrow, the section is a `PAGE_PANEL`, its name in the bar.
 */
export const SETTINGS_SECTION =
	'max-lg:bg-surface-raised max-lg:border-border-strong max-lg:shadow-foot flex flex-col max-lg:rounded-lg max-lg:border lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-x-8 lg:not-first:border-t lg:not-first:pt-8';
export const SETTINGS_HEAD =
	'flex gap-x-3 max-lg:h-10 max-lg:shrink-0 max-lg:items-center max-lg:justify-between max-lg:border-b max-lg:px-4 lg:flex-col lg:items-start lg:gap-y-1';
export const SETTINGS_CARD =
	'lg:bg-surface-raised lg:border-border-strong lg:shadow-foot flex flex-col gap-5 p-4 text-sm lg:rounded-lg lg:border lg:p-5';
/** A name that is a link and keeps the color of the words round it, as an outline's row does. */
export const QUIET_LINK =
	'focus-visible:ring-ring/50 rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3';
/** A link set inline with words, a mention or a field naming a thing: the Button's link look. */
export const INLINE_LINK = `text-primary ${QUIET_LINK}`;
/** A label beside what it describes, such as a plan, a role or where you signed in. Square-cornered like a button, but flat because it cannot be pressed. */
export const TAG = 'text-fg-muted rounded-md border px-1.5 text-xs leading-5 whitespace-nowrap';
/**
 * Figures as rows, each named on the left and given on the right, a rule between them: the admin
 * area's facts, as its stats are listed. On a `<dl>` of `<dt>` and `<dd>` pairs.
 */
export const FACT_ROWS =
	'grid grid-cols-[max-content_minmax(0,1fr)] [&>*]:border-b [&>*]:py-2.5 [&>*:nth-last-child(-n+2)]:border-b-0 [&>dt]:text-fg-muted [&>dt]:pr-8 [&>dd]:text-right [&>dd]:font-medium [&>dd]:tabular-nums';

/** The line between groups of controls in a card over the map, as tall as a control's icon. */
export const GROUP_GAP = 'mx-0.5 data-vertical:h-5 data-vertical:self-center';
