// Makes reports of the page's failures and sends them (PLAN D153): see `failures-told.ts`.
import { BUILD_ID } from 'virtual:build-id';
import { ErrorReporter, environmentOf } from '@map/shared/error-report';
import { version } from '$app/env';

/** One page sends no more than this, however much goes wrong on it. */
const MOST_FROM_A_PAGE = 10;

export function browserReporter(dsn: string): ErrorReporter {
	return new ErrorReporter(
		{
			dsn,
			part: 'browser',
			environment: environmentOf(location.hostname),
			release: BUILD_ID,
			dist: version,
			home: location.origin,
			userAgent: navigator.userAgent,
			limit: { most: MOST_FROM_A_PAGE, everyMs: Number.POSITIVE_INFINITY },
		},
		{
			// As plain text, which needs no leave asked first; kept going if the page is left.
			post: (url, body) =>
				fetch(url, {
					method: 'POST',
					body,
					keepalive: true,
					credentials: 'omit',
					referrerPolicy: 'no-referrer',
				}),
			now: () => Date.now(),
			id: () => crypto.randomUUID(),
		},
	);
}
