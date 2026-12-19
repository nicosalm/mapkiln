// A profile, read on the server as the person asking (PLAN D135), so each card says whether they
// voted for it, and marked with its owner's mark, which the server alone knows (D91). A username
// no one holds is answered as a page that does not exist.

import { error } from '@sveltejs/kit';
import { markOf } from '#lib/account/marks.js';
import { profileOf } from '#lib/gallery/profile.js';
import { isStaff } from '#lib/server/staff.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { PageServerLoad } from './$types';

const NOT_FOUND = 404;

export const load: PageServerLoad = async ({ cookies, params }) => {
	const supabase = requestSupabase(cookies);
	const profile = supabase ? await profileOf(supabase, params.username) : undefined;
	if (!profile) error(NOT_FOUND, 'Not found');
	return { profile, mark: markOf(isStaff(profile.id)) };
};
