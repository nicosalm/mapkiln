// The marks on the avatar of whoever is signed in (PLAN D91), worked out on the server: staff from
// the admins' config, which never reaches the browser, and founder from the account's own rows,
// read under its own session.
import type { SupabaseClient } from '@supabase/supabase-js';
import { FOUNDER_PRODUCT, type Mark } from '../account/marks';

export async function ownMarks(
	supabase: SupabaseClient,
	staff: boolean,
	nowMs: number,
): Promise<Mark[]> {
	const marks: Mark[] = staff ? ['staff'] : [];
	const { data } = await supabase
		.from('entitlements')
		.select('starts_at, ends_at')
		.eq('product', FOUNDER_PRODUCT);
	const running = (data ?? []).some(
		(row: { starts_at: string; ends_at: string | null }) =>
			Date.parse(row.starts_at) <= nowMs &&
			(row.ends_at === null || Date.parse(row.ends_at) > nowMs),
	);
	if (running) marks.push('founder');
	return marks;
}
