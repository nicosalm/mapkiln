// The one Supabase client in the browser. It keeps the session in cookies, so server routes can
// read it too. Where the deployment names no Supabase project (tests, a build run on its own),
// there is none, and the site works as it does for a guest.
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '$app/env/public';
import { authCookieName, holdsAuthCookie } from './auth-cookie';

let client: SupabaseClient | undefined;

export function supabaseConfig(): { url: string; publishableKey: string } | undefined {
	return SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY
		? { url: SUPABASE_URL, publishableKey: SUPABASE_PUBLISHABLE_KEY }
		: undefined;
}

export function supabase(): SupabaseClient | undefined {
	if (client) return client;
	const config = supabaseConfig();
	if (!config) return undefined;
	client = createBrowserClient(config.url, config.publishableKey, {
		auth: { experimental: { passkey: true } },
		cookieOptions: { name: authCookieName(config.url) },
	});
	return client;
}

/** Whether this browser holds a session of the project, or a sign-in to it under way. */
export function holdsSession(): boolean {
	const config = supabaseConfig();
	return config !== undefined && holdsAuthCookie(document.cookie, authCookieName(config.url));
}
