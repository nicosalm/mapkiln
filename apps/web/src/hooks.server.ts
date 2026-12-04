// A request to the admin area is checked here, before any load or action of it runs (PLAN D45).
import type { Handle } from '@sveltejs/kit/hooks';
import { adminAccess } from '#lib/server/admin/access.js';
import { ADMINS } from '#lib/server/staff.js';
import { requestSupabase } from '#lib/server/supabase.js';

const ADMIN_PATH = /^\/admin(\/|$)/;

export const handle: Handle = async ({ event, resolve }) => {
	if (ADMIN_PATH.test(event.url.pathname)) {
		event.locals.admin = await adminAccess(requestSupabase(event.cookies), ADMINS);
	}
	return resolve(event);
};
