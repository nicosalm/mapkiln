// Who is an admin (PLAN D44): the accounts ADMIN_USER_IDS names, set per environment and never in
// code. A value that is not a list of account ids names no one, so a mistake fails closed.
import { z } from 'zod';

const AccountIds = z.array(z.uuid());

export function parseAdminIds(value: string | undefined): ReadonlySet<string> {
	const ids = (value ?? '').split(/[\s,]+/).filter((id) => id.length > 0);
	const parsed = AccountIds.safeParse(ids);
	if (!parsed.success) {
		console.error('ADMIN_USER_IDS holds something other than account ids, so no one is an admin.');
		return new Set();
	}
	return new Set(parsed.data.map((id) => id.toLowerCase()));
}
