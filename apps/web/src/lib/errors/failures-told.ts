// Errors in the browser, told to MapKiln's own error server where a deployment names one (PLAN
// D153). This part is in every page's first script, so it only listens and holds what it hears:
// what makes a report of it (`browser-reporter.ts`) is read once the page has been drawn.
import type { ErrorNote } from '@map/shared/error-report';

export interface HeldFailure {
	error: unknown;
	note: ErrorNote;
}

/** Failures held until they can be told: a page that fails more often than this says nothing new. */
const HELD_MOST = 10;
/** How long the reporter waits for a quiet moment once the page has loaded. */
const QUIET_WITHIN_MS = 4_000;

const held: HeldFailure[] = [];
let tell: ((failure: HeldFailure) => void) | undefined;
/** The route the page is on, by its pattern; nothing while failures are not told at all. */
let routeOf: (() => string | null) | undefined;

function note(error: unknown, about: ErrorNote): void {
	if (!routeOf) return;
	const failure = { error, note: { ...about, route: routeOf() } };
	if (tell) tell(failure);
	else if (held.length < HELD_MOST) held.push(failure);
}

/**
 * Tells of a failure the code met and went on from. `during` says what was being done, in fixed
 * words: never a name, an id or anything else of a world or a person.
 */
export function tellFailure(error: unknown, during: string): void {
	note(error, { during });
}

/** An error event as an error: a worker's, and some of a page's, carry only words and a place. */
export function errorOf(event: ErrorEvent): unknown {
	if (event.error) return event.error;
	const [, name = 'Error', message = event.message] =
		/^(?:Uncaught )?(\w*Error): (.*)$/s.exec(event.message) ?? [];
	return { name, message, stack: `${event.filename}:${event.lineno}:${event.colno}` };
}

/** Tells of what a worker of the page's own throws and nothing catches. */
export function tellOfWorker(worker: Worker, during: string): void {
	worker.addEventListener('error', (event) => tellFailure(errorOf(event), during));
}

/** Runs once the page has loaded and the browser has a quiet moment. */
function onceDrawn(run: () => void): void {
	const quiet = () => {
		if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: QUIET_WITHIN_MS });
		else setTimeout(run, QUIET_WITHIN_MS);
	};
	if (document.readyState === 'complete') quiet();
	else addEventListener('load', quiet, { once: true });
}

/** Listens for what nothing on the page catches, and reads the reporter once the page is drawn. */
export function startTellingFailures(dsn: string, route: () => string | null): void {
	routeOf = route;
	addEventListener('error', (event) => note(errorOf(event), { uncaught: true }));
	addEventListener('unhandledrejection', ({ reason }: PromiseRejectionEvent) =>
		note(reason, { uncaught: true }),
	);
	onceDrawn(() => {
		void import('./browser-reporter')
			.then(({ browserReporter }) => {
				const reporter = browserReporter(dsn);
				tell = ({ error, note }) => void reporter.report(error, note);
				for (const failure of held.splice(0)) tell(failure);
			})
			// Offline, or gone with a deploy: the page goes on without it.
			.catch(() => undefined);
	});
}
