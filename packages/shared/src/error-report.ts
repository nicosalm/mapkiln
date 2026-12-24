// Errors told to MapKiln's own error server (PLAN D153), in the envelope Sentry's clients post and
// GlitchTip reads. One reporter serves the browser, the web Worker and the realtime Worker. A
// report is built from the parts listed here and nothing else: an error's type, its message with
// everything a person may have typed taken out, where in the code it was thrown, and which route,
// build and environment it happened in. No address is ever part of one: an address may carry a
// share or an invite token.

/** Which part of MapKiln an error was thrown in. */
export type ReportedPart = 'browser' | 'web' | 'realtime';

export interface ReporterSettings {
	/** Where reports go: `https://<key>@<host>/<project>`. None are made without it. */
	dsn: string | undefined;
	part: ReportedPart;
	environment: string;
	/** The build that threw. */
	release?: string;
	/** Tells one deployment of a build from the next. */
	dist?: string;
	/** The origin the part's own scripts come from; where it is not given, every script is its own. */
	home?: string;
	/** The browser, as it names itself. */
	userAgent?: string;
	limit: ReportLimitSettings;
}

export interface ReportLimitSettings {
	/** At most this many reports are sent... */
	most: number;
	/** ...in this long, and one error once. */
	everyMs: number;
}

/** What is known of an error beside the error itself. */
export interface ErrorNote {
	/** The route by its pattern (`/w/[id]`), never its address. */
	route?: string | null;
	/** What was being done, in fixed words of the code's own. */
	during?: string;
	/** Whether nothing caught it: it is then told only where a script of the part's own threw it. */
	uncaught?: boolean;
}

/** What a reporter needs of where it runs. */
export interface ReporterMeans {
	post(url: string, body: string): Promise<unknown>;
	now(): number;
	/** A new id, a UUID. */
	id(): string;
}

export interface ReportedFrame {
	filename: string;
	function: string;
	lineno: number;
	colno: number;
	in_app: boolean;
}

export interface ReportedException {
	type: string;
	value: string;
	stacktrace?: { frames: ReportedFrame[] };
	mechanism?: { type: 'generic'; handled: boolean };
}

export interface ErrorReport {
	event_id: string;
	timestamp: number;
	platform: 'javascript';
	level: 'error';
	environment: string;
	release?: string;
	dist?: string;
	transaction?: string;
	tags: { part: ReportedPart; during?: string };
	/** The causes of the error first, the error itself last. */
	exception: { values: ReportedException[] };
	request?: { headers: [['User-Agent', string]] };
}

/** What stands where something was taken out. */
export const HIDDEN = '[...]';
const PAGE = '[page]';
const EXTENSION = '[extension]';
const MESSAGE_READ = 2_000;
const MESSAGE_KEPT = 300;
const FRAMES_KEPT = 30;
const CAUSES_KEPT = 3;
const MS_PER_SECOND = 1_000;

const IDENTIFIER = '[A-Za-z_$][\\w$]{0,60}';
const TYPE = new RegExp(`^${IDENTIFIER}$`);
/** A function as a browser names it: `Object.derive`, `new Editor`, `async derive`, `run/<`. */
const FUNCTION = /^[\w$.<>/ ]{1,100}$/;

/**
 * Where a browser quotes a name out of the code itself (`reading 'items'`), which is what tells one
 * such error from another. Anything else in quotes may be something a person typed.
 */
const NAMES_IN_CODE = [
	new RegExp(`\\b(?:reading|setting|property|construct) (['"])${IDENTIFIER}\\1`, 'g'),
	new RegExp(`\\bexecute '${IDENTIFIER}' on '${IDENTIFIER}'`, 'g'),
];
const OPENING_QUOTE = /(?<![A-Za-z0-9])['‘]|["`“]/;
const CLOSING_QUOTE = /['’](?![A-Za-z0-9])|["`”]/g;
const SEARCHED_IN = /('in' operator to search for ).*$/s;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
/** In order: what is an address goes before what would match a part of one. */
const SECRETS: readonly RegExp[] = [
	/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi,
	/[^\s@"'<>()]+@[^\s@"'<>()]+\.[^\s@"'<>()]+/g,
	/(?<=^|[\s(=:])\/[^\s)]+/g,
	/(?<=^|\s)@[\w.-]+/g,
	/(?<=^|\s)[?#]\S+/g,
	UUID,
	/\b[A-Z0-9]{3,}(?:-[A-Z0-9]{3,}){2,}\b/g,
	/(?=[\w-]*\d)[\w-]{16,}|[\w-]{32,}/g,
	/\d{6,}/g,
];

/** The part of a message between its first quote and its last, taken out: what is quoted may hold quotes itself. */
function withoutQuoted(text: string): string {
	const from = text.search(OPENING_QUOTE);
	if (from < 0) return text;
	let to = text.length;
	for (const { index } of text.matchAll(CLOSING_QUOTE)) if (index > from) to = index + 1;
	return text.slice(0, from) + HIDDEN + text.slice(to);
}

/** An error's message with nothing in it that a person typed, that names them or that opens a door. */
export function scrubMessage(message: string): string {
	const kept: string[] = [];
	const hold = (found: string) => `\u0000${kept.push(found) - 1}\u0000`;
	let text = message.slice(0, MESSAGE_READ).replaceAll('\u0000', '');
	text = text.replace(SEARCHED_IN, `$1${HIDDEN}`).replace(/'in' operator/g, 'in operator');
	for (const name of NAMES_IN_CODE) text = text.replace(name, hold);
	text = withoutQuoted(text);
	for (const secret of SECRETS) text = text.replace(secret, HIDDEN);
	// biome-ignore lint/suspicious/noControlCharactersInRegex: it marks what was held above.
	text = text.replace(/\u0000(\d+)\u0000/g, (_, index) => kept[Number(index)] ?? HIDDEN);
	return text.trim().slice(0, MESSAGE_KEPT);
}

const EXTENSION_SCRIPT = /^(?:[a-z-]+-extension:|webkit-masked-url:)/i;
const SCRIPT = /\.(?:[cm]?js|ts|svelte)$/;
/** What stands before the repository's own folders on the machine that built or serves them. */
const BEFORE_REPOSITORY = /^.*\/(?=(?:apps|packages|node_modules)\/)/;

/** A script by its path alone, with no query, fragment or id in it; a page is not named at all. */
function scriptAt(address: string, home: string | undefined) {
	if (EXTENSION_SCRIPT.test(address)) return { filename: EXTENSION, in_app: false };
	const bare = address.split(/[?#]/)[0] ?? '';
	if (!SCRIPT.test(bare)) return { filename: PAGE, in_app: false };
	const [, origin = '', path = ''] = /^([a-z][\w+.-]*:\/\/[^/]*)?(.*)$/i.exec(bare) ?? [];
	const own = home === undefined || origin === home;
	const place = path.replace(BEFORE_REPOSITORY, '/').replace(UUID, HIDDEN);
	return { filename: own ? `app://${place}` : origin + place, in_app: own };
}

/** `at derive (https://host/script.js:10:5)`: Chromium, Workers and Node. */
const V8_FRAME = /^\s*at (?:(.*?) \()?([^()\s]+):(\d+):(\d+)\)?$/;
/** `derive@https://host/script.js:10:5`: Firefox and Safari. */
const AT_FRAME = /^\s*(?:([^@]*)@)?(\S+):(\d+):(\d+)$/;

/** Where an error was thrown, the innermost call last, as the error server reads it. */
export function framesOf(stack: string, home?: string): ReportedFrame[] {
	const frames: ReportedFrame[] = [];
	for (const line of stack.split('\n')) {
		const [, name = '', address, row, column] = V8_FRAME.exec(line) ?? AT_FRAME.exec(line) ?? [];
		if (!address) continue;
		frames.push({
			...scriptAt(address, home),
			function: FUNCTION.test(name) ? name : '?',
			lineno: Number(row),
			colno: Number(column),
		});
		if (frames.length === FRAMES_KEPT) break;
	}
	return frames.reverse();
}

interface Thrown {
	name: string;
	message: string;
	stack: string;
	cause?: unknown;
}

/** What was thrown, as an error: anything may be, and a value that is none says only what kind it is. */
function thrownOf(value: unknown): Thrown {
	if (typeof value === 'object' && value !== null) {
		const { name, message, stack, cause } = value as Record<string, unknown>;
		if (typeof message === 'string') {
			return {
				name: typeof name === 'string' && TYPE.test(name) ? name : 'Error',
				message,
				stack: typeof stack === 'string' ? stack : '',
				cause,
			};
		}
	}
	return { name: 'NotAnError', message: `Threw a value of type ${typeof value}`, stack: '' };
}

/** What the browsers and Workers call a request that did not get through, or was given up on. */
const EXPECTED_TYPES: ReadonlySet<string> = new Set(['AbortError', 'TimeoutError']);
const EXPECTED_MESSAGES: readonly RegExp[] = [
	/failed to fetch/i,
	/^fetch failed/i,
	/networkerror when attempting to fetch/i,
	/^load failed/i,
	/network connection (?:was )?lost/i,
	/(?:error loading|importing a) (?:dynamically imported )?module/i,
	/internet connection appears to be offline/i,
	/^resizeobserver loop/i,
	/^script error/i,
];

/** Whether an error says only that a connection failed or that something was called off. */
export function isExpected(error: unknown): boolean {
	const { name, message } = thrownOf(error);
	return EXPECTED_TYPES.has(name) || EXPECTED_MESSAGES.some((each) => each.test(message));
}

const LOCAL_HOST = /^(?:localhost|127\.|\[?::1)/;

/** Which environment an address belongs to, by the names the deployments have (PLAN §3). */
export function environmentOf(hostname: string): 'local' | 'preview' | 'production' {
	if (LOCAL_HOST.test(hostname)) return 'local';
	return hostname.includes('-preview') ? 'preview' : 'production';
}

const DSN = /^(https?):\/\/([^@:/]+)@([^/]+)\/(\d+)$/;

/** Where a report to a DSN is posted; none for what is no DSN. */
export function envelopeUrl(dsn: string): string | undefined {
	const [, scheme, key, host, project] = DSN.exec(dsn) ?? [];
	if (!project) return undefined;
	return `${scheme}://${host}/api/${project}/envelope/?sentry_key=${key}&sentry_version=7`;
}

/** Makes reports of errors and sends them, each error once, and never throws or rejects itself. */
export class ErrorReporter {
	readonly #url: string | undefined;
	readonly #told = new Set<string>();
	#since = Number.NEGATIVE_INFINITY;

	constructor(
		private readonly settings: ReporterSettings,
		private readonly means: ReporterMeans,
	) {
		this.#url = settings.dsn ? envelopeUrl(settings.dsn) : undefined;
	}

	async report(error: unknown, note: ErrorNote = {}): Promise<void> {
		try {
			if (!this.#url || isExpected(error)) return;
			const values = this.#exceptions(error, note);
			const innermost = values.at(-1)?.stacktrace?.frames.at(-1);
			if (innermost?.filename === EXTENSION) return;
			// Extensions, injected scripts and other sites' widgets throw in the page as well.
			if (note.uncaught && !values.some((each) => each.stacktrace?.frames.some((f) => f.in_app))) {
				return;
			}
			if (!this.#admits(values)) return;
			await this.means.post(this.#url, this.#envelope(values, note));
		} catch {
			// A report that cannot be made or sent is given up: nothing hangs on it.
		}
	}

	#exceptions(error: unknown, { uncaught = false }: ErrorNote): ReportedException[] {
		const values: ReportedException[] = [];
		let next: unknown = error;
		do {
			const { name, message, stack, cause } = thrownOf(next);
			const frames = framesOf(stack, this.settings.home);
			values.unshift({
				type: name,
				value: scrubMessage(message),
				...(frames.length > 0 ? { stacktrace: { frames } } : {}),
				...(values.length === 0 ? { mechanism: { type: 'generic', handled: !uncaught } } : {}),
			});
			next = cause;
		} while (next !== undefined && next !== null && values.length < CAUSES_KEPT);
		return values;
	}

	#admits(values: readonly ReportedException[]): boolean {
		const { most, everyMs } = this.settings.limit;
		const now = this.means.now();
		if (now - this.#since >= everyMs) {
			this.#since = now;
			this.#told.clear();
		}
		const last = values.at(-1);
		const at = last?.stacktrace?.frames.at(-1);
		const told = [last?.type, last?.value, at?.filename, at?.lineno, at?.colno].join('\n');
		if (this.#told.has(told) || this.#told.size >= most) return false;
		this.#told.add(told);
		return true;
	}

	#envelope(values: ReportedException[], { route, during }: ErrorNote): string {
		const { part, environment, release, dist, userAgent } = this.settings;
		const report: ErrorReport = {
			event_id: this.means.id().replaceAll('-', ''),
			timestamp: this.means.now() / MS_PER_SECOND,
			platform: 'javascript',
			level: 'error',
			environment,
			...(release ? { release } : {}),
			...(dist ? { dist } : {}),
			...(route ? { transaction: route } : {}),
			tags: { part, ...(during ? { during } : {}) },
			exception: { values },
			...(userAgent ? { request: { headers: [['User-Agent', userAgent]] } } : {}),
		};
		const lines = [{ event_id: report.event_id }, { type: 'event' }, report];
		return `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`;
	}
}
