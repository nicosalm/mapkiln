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
/** Where a panel stands over the map: down the right, clear of the zoom controls. */
export const PANEL_DOCK = 'absolute top-3 right-3 bottom-16 w-72';
export const PANEL_HEADER = 'flex items-center justify-between border-b py-1 pr-1 pl-3';
export const PANEL_TITLE = 'text-sm font-semibold';
export const PANEL_BODY = 'flex flex-col gap-5 overflow-y-auto p-3';
/**
 * A menu opened from a small button is as wide as its longest item, where it would otherwise take
 * the button's width and wrap each item over two lines.
 */
export const MENU_WIDTH = 'w-max';
