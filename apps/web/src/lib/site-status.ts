// What holds for the whole site at once (the admin area's Settings), as the server writes it into
// each page's head: a notice, and whether new accounts are paused. Read from the page, both are
// known in its first frame, and no visit asks the database for them.

export interface SiteStatus {
	/** One line over every page. */
	notice?: string;
	signupsPaused: boolean;
}

export const USUAL_STATUS: SiteStatus = { signupsPaused: false };
/** A notice's length (`private.notice_max_length()`). */
export const NOTICE_MAX_LENGTH = 160;

export const NOTICE_META = 'mapkiln:notice';
export const SIGNUPS_META = 'mapkiln:signups';
export const PAUSED = 'paused';
/** Where this browser keeps the notice it was last asked to put away. */
export const NOTICE_DISMISSED_KEY = 'mapkiln:notice-dismissed';

const inBrowser = typeof document !== 'undefined';

export function servedStatus(
	head: Pick<HTMLElement, 'querySelector'> | undefined = inBrowser ? document.head : undefined,
): SiteStatus {
	// Drawn on the server, as the admin area is, a page reads it once it wakes in the browser.
	if (!head) return USUAL_STATUS;
	const said = (name: string) =>
		head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content || undefined;
	return { notice: said(NOTICE_META), signupsPaused: said(SIGNUPS_META) === PAUSED };
}
