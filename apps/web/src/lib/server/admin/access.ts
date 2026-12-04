// Whether a request is an admin's (PLAN D45): an account ADMIN_USER_IDS names, its session signed
// in with the second factor. Anyone else is told the admin area does not exist. The hook works it
// out before any load or action runs, and every load and action asks for it first.
import type { SupabaseClient } from '@supabase/supabase-js';
import { error } from '@sveltejs/kit';

/** An admin's request, an admin's without the second factor, or anyone else's. */
export type AdminAccess = { adminId: string } | 'second factor' | undefined;

const HTTP = { forbidden: 403, notFound: 404 } as const;
/** Supabase's assurance level after the second factor. */
const SECOND_FACTOR = 'aal2';

export async function adminAccess(
	supabase: SupabaseClient | undefined,
	admins: ReadonlySet<string>,
): Promise<AdminAccess> {
	if (!supabase || admins.size === 0) return undefined;
	const { data, error: failed } = await supabase.auth.getClaims();
	if (failed || !data) return undefined;
	const id = String(data.claims.sub).toLowerCase();
	if (!admins.has(id)) return undefined;
	return data.claims.aal === SECOND_FACTOR ? { adminId: id } : 'second factor';
}

/** The admin making the request; for anyone else the request ends here. */
export function requireAdmin(locals: App.Locals): string {
	const access = locals.admin;
	if (access === 'second factor') {
		error(
			HTTP.forbidden,
			'The admin area asks for two-factor. Turn it on from your account page, then sign in with it.',
		);
	}
	if (!access) error(HTTP.notFound, 'Not found');
	return access.adminId;
}
