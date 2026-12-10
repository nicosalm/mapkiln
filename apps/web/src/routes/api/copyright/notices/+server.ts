// A copyright notice (PLAN D92), from anyone, signed in or not.

import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { NOTICE_MESSAGES, NoticeSchema } from '#lib/copyright/notices.js';
import { declaresAtMost, TOO_LARGE } from '#lib/server/body.js';
import { noticeFor } from '#lib/server/notices.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

const HTTP = { invalid: 422, unavailable: 503 } as const;
/** A notice with every part at its longest, in any script, with room to spare. */
const NOTICE_MAX_BYTES = 65_536;

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
	if (!declaresAtMost(request, NOTICE_MAX_BYTES)) {
		return json({ message: NOTICE_MESSAGES.invalid }, { status: TOO_LARGE });
	}
	const supabase = requestSupabase(cookies);
	if (!supabase) return json({ message: NOTICE_MESSAGES.failed }, { status: HTTP.unavailable });
	const parsed = NoticeSchema.safeParse(await request.json().catch(() => undefined));
	if (!parsed.success) return json({ message: NOTICE_MESSAGES.invalid }, { status: HTTP.invalid });
	const answer = await noticeFor(supabase, env.NOTICE_LIMIT, getClientAddress(), parsed.data);
	return json(answer.body, { status: answer.status });
};
