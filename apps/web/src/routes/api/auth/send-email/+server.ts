// Supabase's send-email hook (PLAN D93): Supabase Auth hands every email it would send here, signed
// with the shared secret, and MapKiln sends it through Cloudflare Email Service. Unset, the route
// is not there; where Supabase sends its own (the local stack's mail catcher), nothing calls it.

// SvelteKit 3 on the Cloudflare Vite plugin passes no `platform`: a Worker's bindings come from here.
import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { declaresAtMost, EVENT_MAX_BYTES, TOO_LARGE } from '#lib/server/body.js';
import { hookEmails } from '#lib/server/email/messages.js';
import { sendAll } from '#lib/server/email/send.js';
import { verifyWebhook } from '#lib/server/email/webhook.js';
import { SEND_EMAIL_HOOK_SECRET } from '$app/env/private';
import type { RequestHandler } from './$types';

/** What Supabase reads from a hook that failed: its own shape, with the status it should report. */
function hookError(status: number, message: string) {
	return json({ error: { http_code: status, message } }, { status });
}

const HTTP = { unauthorized: 401, notFound: 404, badRequest: 422, failed: 500 } as const;

export const POST: RequestHandler = async ({ request }) => {
	const binding = env.EMAIL;
	if (!SEND_EMAIL_HOOK_SECRET || !binding) return new Response(null, { status: HTTP.notFound });
	if (!declaresAtMost(request, EVENT_MAX_BYTES))
		return hookError(TOO_LARGE, 'The hook’s body was too long.');
	const body = await request.text();
	if (!(await verifyWebhook(SEND_EMAIL_HOOK_SECRET, request.headers, body))) {
		return hookError(HTTP.unauthorized, 'The hook’s signature did not match.');
	}
	let payload: unknown;
	try {
		payload = JSON.parse(body);
	} catch {
		return hookError(HTTP.badRequest, 'The hook’s body was not JSON.');
	}
	const emails = hookEmails(payload);
	if (!emails) return hookError(HTTP.badRequest, 'The hook’s body was not a send-email payload.');
	try {
		await sendAll(binding, emails);
	} catch (error) {
		console.error('send-email hook failed', error);
		return hookError(HTTP.failed, 'The email could not be sent.');
	}
	return json({});
};
