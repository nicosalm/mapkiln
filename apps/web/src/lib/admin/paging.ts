// The admin area's lists, a page at a time (DATA_MODEL §5).

/** Rows on a page of any list. */
export const ADMIN_PAGE_ROWS = 25;
/** The most rows Postgres gives one page (`private.admin_page_max()`). */
export const ADMIN_PAGE_MAX = 100;
/** Where each list keeps its page in the address: the flags and codes pages page lists apart. */
export const PAGE_PARAMS = {
	page: 'page',
	takenDown: 'taken',
	reported: 'reported',
	redeemed: 'redeemed',
} as const;
