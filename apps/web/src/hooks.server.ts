// A request to the admin area is checked here, before any load or action of it runs (PLAN D45).
import type { Handle } from '@sveltejs/kit/hooks';
import { adminAccess } from '#lib/server/admin/access.js';
import { parseAdminIds } from '#lib/server/admin/config.js';
import { requestSupabase } from '#lib/server/supabase.js';
import { ADMIN_USER_IDS } from '$app/env/private';

/** Read once, as the server starts (PLAN D44). */
const ADMINS = parseAdminIds(ADMIN_USER_IDS);
const ADMIN_PATH = /^\/admin(\/|$)/;

export const handle: Handle = async ({ event, resolve }) => {
	if (ADMIN_PATH.test(event.url.pathname)) {
		event.locals.admin = await adminAccess(requestSupabase(event.cookies), ADMINS);
	}
	return resolve(event);
};
