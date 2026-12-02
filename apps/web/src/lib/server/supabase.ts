// Supabase for a request, as the person making it: their session from its cookies, so every
// rule in Postgres decides for them. Undefined where the deployment names no project.

import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Cookies } from '@sveltejs/kit';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '$app/env/public';

export function requestSupabase(cookies: Cookies): SupabaseClient | undefined {
	if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return undefined;
	return createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
		cookies: {
			getAll: () => cookies.getAll(),
			setAll: (set) => {
				for (const { name, value, options } of set)
					cookies.set(name, value, { ...options, path: '/' });
			},
		},
	});
}
