// A message to support from the site's Contact and Feedback (PLAN D93), from anyone.

import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { declaresAtMost, JSON_MAX_BYTES, TOO_LARGE } from '#lib/server/body.js';
import { sendAll } from '#lib/server/email/send.js';
import { requestSupabase } from '#lib/server/supabase.js';
import { accountOf, takeSupportMessage } from '#lib/server/support.js';
import { passesTurnstile } from '#lib/server/turnstile.js';
import { TURNSTILE_SECRET_KEY } from '$app/env/private';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies, getClientAddress, url }) => {
	if (!declaresAtMost(request, JSON_MAX_BYTES)) return new Response(null, { status: TOO_LARGE });
	const address = getClientAddress();
	const answer = await takeSupportMessage(
		await request.json().catch(() => undefined),
		{
			account: await accountOf(requestSupabase(cookies)),
			address,
			browser: request.headers.get('user-agent') ?? '',
			origin: url.origin,
		},
		{
			limiter: env.SUPPORT_LIMIT,
			passesCheck: async (token) =>
				!TURNSTILE_SECRET_KEY || passesTurnstile(TURNSTILE_SECRET_KEY, token, address),
			send: (email) => sendAll(env.EMAIL, [email]),
		},
	);
	if (answer.message) return json({ message: answer.message }, { status: answer.status });
	return new Response(null, { status: answer.status });
};
