// The marks on avatars (PLAN D91), worked out on the server: staff from the admins' config, which
// never reaches the browser.
import type { SupabaseClient } from '@supabase/supabase-js';
import { type Mark, markOf } from '../account/marks';

/** Someone a world shows an avatar for, with the one mark it carries, if any. */
export interface MarkedPerson {
	id: string;
	mark?: Mark;
}

/** Those of whoever is signed in. */
export function ownMarks(staff: boolean): Mark[] {
	return staff ? ['staff'] : [];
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
	return ((data as { user_id: string }[] | null) ?? []).map((row) => {
		const mark = markOf(isStaff(row.user_id));
		return mark ? { id: row.user_id, mark } : { id: row.user_id };
	});
}
