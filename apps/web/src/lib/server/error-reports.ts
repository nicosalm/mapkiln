// Errors thrown while the Worker answers a request, told to MapKiln's own error server where the
// deployment names one (PLAN D153). The answer never waits for it.

import { waitUntil } from 'cloudflare:workers';
import { BUILD_ID } from 'virtual:build-id';
import { ErrorReporter, environmentOf } from '@map/shared/error-report';
import { version } from '$app/env';
import { ERROR_REPORTS_DSN } from '$app/env/public';

const LIMIT = { most: 20, everyMs: 10 * 60 * 1_000 };
const SEND_TIMEOUT_MS = 5_000;

let reporter: ErrorReporter | undefined;

export function reportServerError(error: unknown, route: string | null, hostname: string): void {
	if (!ERROR_REPORTS_DSN) return;
	reporter ??= new ErrorReporter(
		{
			dsn: ERROR_REPORTS_DSN,
			part: 'web',
			environment: environmentOf(hostname),
			release: BUILD_ID,
			dist: version,
			limit: LIMIT,
		},
		{
			post: (url, body) =>
				fetch(url, { method: 'POST', body, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) }),
			now: () => Date.now(),
			id: () => crypto.randomUUID(),
		},
	);
	waitUntil(reporter.report(error, { route }));
}
