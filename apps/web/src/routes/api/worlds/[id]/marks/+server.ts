// The marks on the people a world shows an avatar for (PLAN D91), for someone in it.

import { json } from '@sveltejs/kit';
import { worldMarks } from '#lib/server/marks.js';
import { isStaff } from '#lib/server/staff.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

const NOT_FOUND = 404;

export const GET: RequestHandler = async ({ cookies, params }) => {
	const supabase = requestSupabase(cookies);
	const people = supabase && (await worldMarks(supabase, params.id, isStaff));
	if (!people) return new Response(null, { status: NOT_FOUND });
	return json({ people });
};
