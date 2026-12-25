// Supabase for a request, as the person making it: their session from its cookies, so every
// rule in Postgres decides for them. Or as no one, for what anyone may read. Undefined where the
// deployment names no project.

import { createServerClient } from '@supabase/ssr';
import type { Cookies } from '@sveltejs/kit';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '$app/env/public';
import { authCookieName, holdsAuthCookie } from '../supabase/auth-cookie';
import type { Database, Supabase } from '../supabase/types';

export function requestSupabase(cookies: Cookies): Supabase | undefined {
	if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return undefined;
	return createServerClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
		cookieOptions: { name: authCookieName(SUPABASE_URL) },
		cookies: {
			getAll: () => cookies.getAll(),
			setAll: (set) => {
				// Only deletions: a session that could not be renewed. The server asks from an address all
				// its requests share, and may be refused for asking too often, which says nothing of the
				// session. The page's own client finds out whether it is over, and clears it.
				if (set.every(({ value }) => value === '')) return;
				for (const { name, value, options } of set)
					cookies.set(name, value, { ...options, path: '/' });
			},
		},
	});
}

/** Whether a request comes with a session, or a sign-in under way, read from its cookies alone. */
export function holdsSession(request: Request): boolean {
	if (!SUPABASE_URL) return false;
	return holdsAuthCookie(request.headers.get('cookie') ?? '', authCookieName(SUPABASE_URL));
}

/**
 * Supabase as no one in particular: what anyone may read, asked without a session, so the answer
 * is the same whoever asks and no session is touched on the way.
 */
export function anonSupabase(): Supabase | undefined {
	if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return undefined;
	return createServerClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
		cookies: { getAll: () => [], setAll: () => undefined },
	});
}
