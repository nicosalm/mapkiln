// What /health answers an uptime monitor: whether this deployment reaches its database. It asks
// Postgres the smallest question anyone may ask, and gives up quickly, so a database that hangs
// is reported as down rather than leaving the monitor waiting.
import type { Supabase } from '../supabase/types';

/** How long the database has to answer before the deployment is reported as down. */
export const HEALTH_TIMEOUT_MS = 2000;

const HTTP = { ok: 200, unavailable: 503 } as const;
const HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store' };

export type Health = { status: 'ok' } | { status: 'unavailable'; unreachable: 'database' };

async function databaseAnswers(supabase: Supabase | undefined, timeoutMs: number) {
	if (!supabase) return false;
	const { error } = await supabase
		.rpc('free_entitlements')
		.abortSignal(AbortSignal.timeout(timeoutMs))
		.then(
			(answer) => answer,
			(error: unknown) => ({ error }),
		);
	return !error;
}

export async function healthAnswer(
	supabase: Supabase | undefined,
	timeoutMs = HEALTH_TIMEOUT_MS,
): Promise<Response> {
	const up = await databaseAnswers(supabase, timeoutMs);
	const body: Health = up ? { status: 'ok' } : { status: 'unavailable', unreachable: 'database' };
	return new Response(JSON.stringify(body), {
		status: up ? HTTP.ok : HTTP.unavailable,
		headers: HEADERS,
	});
}
