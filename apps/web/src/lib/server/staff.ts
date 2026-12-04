// Who is MapKiln staff (PLAN D44, D91): the admins ADMIN_USER_IDS names, read here on the server
// alone, so the staff mark is never stored and the list never reaches the browser.
import { ADMIN_USER_IDS } from '$app/env/private';
import { parseAdminIds } from './admin/config';

/** Read once, as the server starts. */
export const ADMINS = parseAdminIds(ADMIN_USER_IDS);

export function isStaff(accountId: string): boolean {
	return ADMINS.has(accountId.toLowerCase());
}
