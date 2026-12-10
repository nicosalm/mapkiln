// Where signing in starts and where it returns to.
import { WORLDS_PATH } from '../components/site/site';

export const SIGN_IN_PATH = '/sign-in';
/** Where someone goes once signed in when they came from nowhere in particular. */
export const AFTER_SIGN_IN_PATH = WORLDS_PATH;
const NEXT_PARAM = 'next';

type PageUrl = Pick<URL, 'pathname' | 'search'> & {
	searchParams: Pick<URLSearchParams, 'get'>;
};

/** The sign-in page, returning to `from` afterwards, unless `from` is the sign-in page itself. */
export function signInHref(from: PageUrl): string {
	if (from.pathname === SIGN_IN_PATH) return SIGN_IN_PATH;
	const params = new URLSearchParams({ [NEXT_PARAM]: `${from.pathname}${from.search}` });
	return `${SIGN_IN_PATH}?${params}`;
}

/** The site's pages that show the same to everyone: there is nothing on them to come back to signed in. */
const SAME_FOR_EVERYONE = new Set(['/', '/about', '/pricing', '/terms', '/privacy', '/license']);

/**
 * The sign-in page as a bar's Sign in offers it: returning to `from`, unless that is a page of
 * the site that shows the same to everyone, from which signing in leads to the person's worlds.
 */
export function barSignInHref(from: PageUrl): string {
	return SAME_FOR_EVERYONE.has(from.pathname) ? SIGN_IN_PATH : signInHref(from);
}

/**
 * Where to go once signed in: the page asked for, if it is a path on this site. Anything else (a
 * full address, `//host`, a backslash trick) is ignored, so the link cannot send anyone away.
 */
export function afterSignIn(url: PageUrl): string {
	const next = url.searchParams.get(NEXT_PARAM);
	if (!next?.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
		return AFTER_SIGN_IN_PATH;
	}
	return next;
}

/**
 * Where a provider sends the person back to: the sign-in page with only where to go next, so
 * what the page's address said of an earlier try (a provider's error) does not come back with it.
 */
export function providerReturnUrl(url: PageUrl & Pick<URL, 'origin'>): string {
	const next = url.searchParams.get(NEXT_PARAM);
	const query = next ? `?${new URLSearchParams({ [NEXT_PARAM]: next })}` : '';
	return `${url.origin}${SIGN_IN_PATH}${query}`;
}
