// What /health answers an uptime monitor: whether the Worker reaches Supabase, which every room
// asks who is connecting. It asks Postgres the smallest question anyone may ask, and gives up
// quickly, so a database that hangs is reported as down rather than leaving the monitor waiting.
import { HttpStatus } from './http';

/** How long the database has to answer before the Worker is reported as down. */
export const HEALTH_TIMEOUT_MS = 2000;

const HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store' };

export type Health = { status: 'ok' } | { status: 'unavailable'; unreachable: 'database' };

/** The part of `Env` the check reads, widened so any deployment's values fit. */
type HealthEnv = { SUPABASE_URL: string; SUPABASE_PUBLISHABLE_KEY: string };

async function databaseAnswers(env: HealthEnv, timeoutMs: number): Promise<boolean> {
	const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/free_entitlements`, {
		method: 'POST',
		headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json' },
		body: '{}',
		signal: AbortSignal.timeout(timeoutMs),
	}).catch(() => undefined);
	await response?.body?.cancel();
	return response?.ok ?? false;
}

export async function healthAnswer(
	env: HealthEnv,
	timeoutMs = HEALTH_TIMEOUT_MS,
): Promise<Response> {
	const up = await databaseAnswers(env, timeoutMs);
	const body: Health = up ? { status: 'ok' } : { status: 'unavailable', unreachable: 'database' };
	return new Response(JSON.stringify(body), {
		status: up ? HttpStatus.ok : HttpStatus.unavailable,
		headers: HEADERS,
	});
}
