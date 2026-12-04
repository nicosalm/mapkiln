// The marks on avatars (PLAN D91), worked out on the server: staff from the admins' config, which
// never reaches the browser, and founder from the entitlements.
import type { SupabaseClient } from '@supabase/supabase-js';
import { FOUNDER_PRODUCT, type Mark, markOf } from '../account/marks';

/** Someone a world shows an avatar for, with the one mark it carries, if any. */
export interface MarkedPerson {
	id: string;
	mark?: Mark;
}

/**
 * Those of whoever is signed in, from their own rows, read under their own session: a founder row
 * runs by the database's clock, so a purchase just written shows at once.
 */
export async function ownMarks(supabase: SupabaseClient, staff: boolean): Promise<Mark[]> {
	const marks: Mark[] = staff ? ['staff'] : [];
	const { data } = await supabase.rpc('my_holdings');
	const founder = ((data as { product: string | null; running: boolean }[] | null) ?? []).some(
		(row) => row.product === FOUNDER_PRODUCT && row.running,
	);
	if (founder) marks.push('founder');
	return marks;
}

/**
 * Those of the people a world shows an avatar for, its members and whoever kept a version of it,
 * asked under the session of someone in it; undefined for anyone else.
 */
export async function worldMarks(
	supabase: SupabaseClient,
	worldId: string,
	isStaff: (accountId: string) => boolean,
): Promise<MarkedPerson[] | undefined> {
	const { data, error } = await supabase.rpc('world_marks', { p_world_id: worldId });
	if (error) return undefined;
	return ((data as { user_id: string; founder: boolean }[] | null) ?? []).map((row) => {
		const mark = markOf(isStaff(row.user_id), row.founder);
		return mark ? { id: row.user_id, mark } : { id: row.user_id };
	});
}
