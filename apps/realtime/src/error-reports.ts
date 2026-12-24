// What fails in the realtime Worker and its rooms, told to MapKiln's own error server where the
// deployment names one (PLAN D153). A world's id goes to the log and never into a report.
import { ErrorReporter, environmentOf } from '@map/shared/error-report';

/** What a deployment may set beside the bindings `Env` names: reports are made only with a DSN. */
export interface ReportsEnv {
	ERROR_REPORTS_DSN?: string;
	/** Cloudflare's own word for which version of the Worker runs. */
	CF_VERSION_METADATA?: { id: string };
	/** The app's address, which tells the environment. */
	APP_URL: string;
}

const LIMIT = { most: 20, everyMs: 10 * 60 * 1_000 };
/** A room holds its work this long at most for a report to leave. */
const SEND_TIMEOUT_MS = 2_000;

let reporter: ErrorReporter | undefined;

/** Tells of a failure: `during` says what was being done, in fixed words. It never rejects. */
export async function reportFailure(
	env: ReportsEnv,
	error: unknown,
	during: string,
): Promise<void> {
	if (!env.ERROR_REPORTS_DSN) return;
	reporter ??= new ErrorReporter(
		{
			dsn: env.ERROR_REPORTS_DSN,
			part: 'realtime',
			environment: environmentOf(new URL(env.APP_URL).hostname),
			release: env.CF_VERSION_METADATA?.id,
			limit: LIMIT,
		},
		{
			post: (url, body) =>
				fetch(url, { method: 'POST', body, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) }),
			now: () => Date.now(),
			id: () => crypto.randomUUID(),
		},
	);
	await reporter.report(error, { during });
}

/** Runs something, and tells of what it throws before it is thrown on. */
export async function reporting<T>(
	env: ReportsEnv,
	during: string,
	run: () => T | Promise<T>,
): Promise<T> {
	try {
		return await run();
	} catch (error) {
		await reportFailure(env, error, during);
		throw error;
	}
}
