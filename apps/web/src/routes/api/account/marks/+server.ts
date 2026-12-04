// The marks on the signed-in account's avatar (PLAN D91), for its account menu.

import { json } from '@sveltejs/kit';
import { ownMarks } from '#lib/server/marks.js';
import { isStaff } from '#lib/server/staff.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies }) => {
	const supabase = requestSupabase(cookies);
	const { data } = (await supabase?.auth.getClaims()) ?? { data: null };
	const accountId = data?.claims.sub;
	if (!supabase || !accountId) return json({ marks: [] });
	return json({ marks: await ownMarks(supabase, isStaff(accountId), Date.now()) });
};
