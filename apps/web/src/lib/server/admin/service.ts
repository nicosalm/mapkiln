// The service role, which passes every rule in Postgres: for the admin area's server code alone
// (CLAUDE.md, Admin), reached only once the request's admin is checked. Lint keeps every other
// module from importing this one.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { error } from '@sveltejs/kit';
import { SUPABASE_SECRET_KEY } from '$app/env/private';
import { SUPABASE_URL } from '$app/env/public';

const NOT_FOUND = 404;

/** The service client, where the deployment has its key; without one there is no admin area. */
export function requireService(): SupabaseClient {
	if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) error(NOT_FOUND, 'Not found');
	return createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
		auth: { persistSession: false, autoRefreshToken: false },
	});
}
