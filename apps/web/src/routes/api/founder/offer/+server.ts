// The founder offer as anyone may see it (PLAN D87): its places, how many are sold, when it
// closes, whether it is open, and whether this deployment sells it.

import { json } from '@sveltejs/kit';
import { stripeSettings } from '#lib/server/billing/config.js';
import { founderOffer } from '#lib/server/billing/founder.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

const NOT_FOUND = 404;

export const GET: RequestHandler = async ({ cookies }) => {
	const supabase = requestSupabase(cookies);
	if (!supabase) return new Response(null, { status: NOT_FOUND });
	return json({ ...(await founderOffer(supabase)), checkout: stripeSettings() !== undefined });
};
