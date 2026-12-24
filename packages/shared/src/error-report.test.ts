import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	type ErrorReport,
	ErrorReporter,
	envelopeUrl,
	environmentOf,
	framesOf,
	HIDDEN,
	isExpected,
	type ReporterSettings,
	scrubMessage,
} from './error-report';

const DSN = 'https://key123@errors.example/7';
const HOME = 'https://mapkiln.com';
const SCRIPT = `${HOME}/_app/immutable/chunks/Bx3kP9_a.js`;
const WORLD_ID = '7814eae4-c298-4bfd-8c27-d7aa6067d2c6';
const VIEW_TOKEN = 'q8ZrT2mWc5Lx0NvKd7Yp3HsB';
const SECRETS = [WORLD_ID, VIEW_TOKEN, 'ada@example.com', 'BETA-AAAA-BBBB-CCCC', 'Holt Town'];

const thrown = (parts: { name?: string; message?: string; stack?: string; cause?: unknown }) => ({
	name: 'Error',
	message: 'It broke',
	stack: `Error: It broke\n    at derive (${SCRIPT}:10:5)`,
	...parts,
});

function reporter(settings: Partial<ReporterSettings> = {}) {
	const sent: { url: string; body: string; report: ErrorReport }[] = [];
	let now = 1_000;
	const made = new ErrorReporter(
		{
			dsn: DSN,
			part: 'browser',
			environment: 'preview',
			home: HOME,
			limit: { most: 5, everyMs: 60_000 },
			...settings,
		},
		{
			post: async (url, body) => {
				sent.push({ url, body, report: JSON.parse(body.split('\n')[2] ?? '') });
			},
			now: () => now,
			id: () => WORLD_ID,
		},
	);
	return {
		made,
		sent,
		pass: (ms: number) => {
			now += ms;
		},
	};
}

describe('an error’s message', () => {
	it('keeps what tells one fault in the code from another', () => {
		for (const kept of [
			"Cannot read properties of undefined (reading 'items')",
			'can\'t access property "items", scene is undefined',
			"Failed to execute 'postMessage' on 'Worker'",
			'scene.items.map is not a function',
			'Maximum call stack size exceeded',
			'Unsupported geometry format 3',
			'A world could not be read from its room',
		]) {
			expect(scrubMessage(kept)).toBe(kept);
		}
	});

	it('loses whatever may be typed by a person, name them or open a door', () => {
		for (const [message, scrubbed] of [
			[
				'Unexpected token \'H\', "Holt Town" is not valid JSON',
				`Unexpected token ${HIDDEN} is not valid JSON`,
			],
			[
				'Unexpected token \'x\', "{"name":"Holt Town"}" is not valid JSON',
				`Unexpected token ${HIDDEN} is not valid JSON`,
			],
			[
				'JSON Parse error: Unexpected identifier "Holt"',
				`JSON Parse error: Unexpected identifier ${HIDDEN}`,
			],
			[
				"Cannot create property 'x' on string 'Holt Town'",
				`Cannot create property 'x' on string ${HIDDEN}`,
			],
			[
				"Cannot use 'in' operator to search for 'x' in Holt Town",
				`Cannot use in operator to search for ${HIDDEN}`,
			],
			['No code reached ada@example.com', `No code reached ${HIDDEN}`],
			[`No world ${WORLD_ID} in this browser`, `No world ${HIDDEN} in this browser`],
			[
				`Could not open ${HOME}/w/${WORLD_ID}#view=${VIEW_TOKEN} now`,
				`Could not open ${HIDDEN} now`,
			],
			[`Nothing at /join#${VIEW_TOKEN}`, `Nothing at ${HIDDEN}`],
			[`The hash was #view=${VIEW_TOKEN}`, `The hash was ${HIDDEN}`],
			['BETA-AAAA-BBBB-CCCC is spent', `${HIDDEN} is spent`],
			['The code 482913 is wrong', `The code ${HIDDEN} is wrong`],
			['@ada is taken', `${HIDDEN} is taken`],
		] as const) {
			expect(scrubMessage(message), message).toBe(scrubbed);
		}
	});

	it('never lets quoted text through, whatever quotes it holds itself', () => {
		const typed = fc.string({ unit: 'grapheme', maxLength: 60 });
		fc.assert(
			fc.property(typed, typed, fc.constantFrom('"', "'", '`'), (before, after, quote) => {
				const text = `${before}Zephyrhold${after}`;
				expect(scrubMessage(`Bad value ${quote}${text}${quote} given`)).not.toContain('Zephyrhold');
				expect(scrubMessage(`${JSON.stringify({ name: text })} is no world`)).not.toContain(
					'Zephyrhold',
				);
			}),
		);
	});

	it('is short, and takes a long one no time', () => {
		expect(scrubMessage('word '.repeat(100_000)).length).toBeLessThanOrEqual(300);
	});
});

describe('where an error was thrown', () => {
	it('reads Chromium’s, Firefox’s and Safari’s stacks alike, the innermost call last', () => {
		const chromium = `TypeError: x\n    at Object.derive (${SCRIPT}:10:5)\n    at async run (${SCRIPT}:2:1)\n    at ${SCRIPT}:1:9`;
		const firefox = `derive@${SCRIPT}:10:5\nasync*run@${SCRIPT}:2:1\n@${SCRIPT}:1:9\n`;
		const place = 'app:///_app/immutable/chunks/Bx3kP9_a.js';
		for (const stack of [chromium, firefox]) {
			const frames = framesOf(stack, HOME);
			expect(frames.map(({ lineno, colno }) => [lineno, colno])).toEqual([
				[1, 9],
				[2, 1],
				[10, 5],
			]);
			expect(frames.every(({ filename, in_app }) => filename === place && in_app)).toBe(true);
			expect(frames.at(-1)?.function).toMatch(/derive$/);
		}
	});

	it('names no page, and leaves every token and id out of an address', () => {
		const stack = [
			'Error: x',
			`    at inline (${HOME}/w/${WORLD_ID}#view=${VIEW_TOKEN}:3:7)`,
			`    at ${HOME}/redeem/BETA-AAAA-BBBB-CCCC:1:1`,
			`    at load (${SCRIPT}?next=/join%23${VIEW_TOKEN}#${VIEW_TOKEN}:1:1)`,
			`    at read (${HOME}/worlds/${WORLD_ID}/a.js:1:1)`,
			`    at blob (blob:${HOME}/${WORLD_ID}:1:1)`,
			`    at new ada@example.com (${SCRIPT}:4:4)`,
		].join('\n');
		const text = JSON.stringify(framesOf(stack, HOME));
		for (const secret of SECRETS) expect(text).not.toContain(secret);
		expect(framesOf(stack, HOME)).toHaveLength(6);
	});

	it('tells the app’s own scripts from others, and cuts the way to the repository short', () => {
		const own = (stack: string, home?: string) =>
			framesOf(stack, home).map((f) => [f.filename, f.in_app]);
		expect(own('at f (https://other.example/widget.js:1:1)', HOME)).toEqual([
			['https://other.example/widget.js', false],
		]);
		expect(own('at f (chrome-extension://abcdef/content.js:1:1)', HOME)).toEqual([
			['[extension]', false],
		]);
		expect(own('at f (/Users/someone/dev/mapkiln/apps/web/src/a.ts:1:1)')).toEqual([
			['app:///apps/web/src/a.ts', true],
		]);
		expect(own('at f (index.js:1:1)')).toEqual([['app://index.js', true]]);
	});
});

describe('the errors told', () => {
	it('are posted as an envelope that holds only what a report is made of', async () => {
		const { made, sent } = reporter({ release: 'abc', dist: '17', userAgent: 'Browser/1' });
		await made.report(thrown({ name: 'TypeError' }), {
			route: '/w/[id]',
			during: 'drawing the map',
		});
		expect(sent[0]?.url).toBe(
			'https://errors.example/api/7/envelope/?sentry_key=key123&sentry_version=7',
		);
		expect(sent[0]?.body.split('\n').slice(0, 2)).toEqual([
			`{"event_id":"${WORLD_ID.replaceAll('-', '')}"}`,
			'{"type":"event"}',
		]);
		expect(sent[0]?.report).toEqual({
			event_id: WORLD_ID.replaceAll('-', ''),
			timestamp: 1,
			platform: 'javascript',
			level: 'error',
			environment: 'preview',
			release: 'abc',
			dist: '17',
			transaction: '/w/[id]',
			tags: { part: 'browser', during: 'drawing the map' },
			exception: {
				values: [
					{
						type: 'TypeError',
						value: 'It broke',
						stacktrace: {
							frames: [
								{
									filename: 'app:///_app/immutable/chunks/Bx3kP9_a.js',
									in_app: true,
									function: 'derive',
									lineno: 10,
									colno: 5,
								},
							],
						},
						mechanism: { type: 'generic', handled: true },
					},
				],
			},
			request: { headers: [['User-Agent', 'Browser/1']] },
		});
	});

	it('carry no secret from the message, the stack, the name, the cause or anything hung on the error', async () => {
		const { made, sent } = reporter();
		const address = `${HOME}/w/${WORLD_ID}?as=ada@example.com#view=${VIEW_TOKEN}`;
		const loaded = {
			name: `Holt Town ${VIEW_TOKEN}`,
			message: `Opening ${address} for ada@example.com by BETA-AAAA-BBBB-CCCC gave "Holt Town"`,
			stack: `Error: "Holt Town"\n    at open (${address}:1:1)\n    at go (${SCRIPT}?t=${VIEW_TOKEN}:1:2)`,
			url: address,
			body: 'Holt Town',
		};
		await made.report({ ...loaded, cause: { ...loaded, cause: loaded } }, { route: '/w/[id]' });
		expect(sent).toHaveLength(1);
		for (const secret of SECRETS) expect(sent[0]?.body).not.toContain(secret);
		expect(sent[0]?.report.exception.values).toHaveLength(3);
	});

	it('are none without a DSN, or with what is no DSN', async () => {
		for (const dsn of [undefined, '', 'errors.example/7', 'https://errors.example/7']) {
			const { made, sent } = reporter({ dsn });
			await made.report(thrown({}));
			expect(sent).toEqual([]);
		}
		expect(envelopeUrl('https://k@h/not-a-project')).toBeUndefined();
	});

	it('leave out what failed for want of a connection, or was called off', async () => {
		const { made, sent } = reporter();
		for (const [name, message] of [
			['TypeError', 'Failed to fetch'],
			['TypeError', 'NetworkError when attempting to fetch resource.'],
			['TypeError', 'Load failed'],
			['TypeError', `Failed to fetch dynamically imported module: ${SCRIPT}`],
			['TypeError', 'error loading dynamically imported module'],
			['TypeError', 'Importing a module script failed.'],
			['AbortError', 'The user aborted a request.'],
			['Error', 'ResizeObserver loop completed with undelivered notifications.'],
		] as const) {
			expect(isExpected({ name, message }), message).toBe(true);
			await made.report(thrown({ name, message }));
		}
		expect(sent).toEqual([]);
		expect(isExpected(new Error('Loading the pack failed'))).toBe(false);
	});

	it('leave out what an extension or another site’s script threw in the page', async () => {
		const { made, sent } = reporter();
		const uncaught = { uncaught: true };
		await made.report(thrown({ stack: 'at f (chrome-extension://abc/c.js:1:1)' }), uncaught);
		await made.report(
			thrown({ stack: `at f (moz-extension://abc/c.js:1:1)\nat g (${SCRIPT}:1:1)` }),
			uncaught,
		);
		await made.report(thrown({ stack: 'at f (https://other.example/w.js:1:1)' }), uncaught);
		await made.report(thrown({ stack: '' }), uncaught);
		await made.report('a string', uncaught);
		expect(sent).toEqual([]);
		await made.report(thrown({}), uncaught);
		expect(sent[0]?.report.exception.values[0]?.mechanism?.handled).toBe(false);
	});

	it('are told once each, and no more than the limit, until its time has passed', async () => {
		const { made, sent, pass } = reporter();
		await made.report(thrown({}));
		await made.report(thrown({}));
		expect(sent).toHaveLength(1);
		for (let k = 0; k < 20; k++) await made.report(thrown({ message: `Broke ${k}` }));
		expect(sent).toHaveLength(5);
		pass(60_000);
		await made.report(thrown({}));
		expect(sent).toHaveLength(6);
	});

	it('say what kind of value was thrown where it is no error, and nothing of the value', async () => {
		const { made, sent } = reporter();
		await made.report('Holt Town', { during: 'saving' });
		await made.report({ hint: 'Holt Town' }, { during: 'saving' });
		await made.report(null, { during: 'saving' });
		expect(sent.map(({ body }) => body).join()).not.toContain('Holt');
		expect(sent.map(({ report }) => report.exception.values.map(({ value }) => value))).toEqual([
			['Threw a value of type string'],
			['Threw a value of type object'],
		]);
	});

	it('never throw themselves, whatever was thrown and whether or not they can be sent', async () => {
		const trap = new Proxy(
			{},
			{
				get: () => {
					throw new Error('no');
				},
			},
		);
		const { made } = reporter();
		await expect(made.report(trap)).resolves.toBeUndefined();
		const looped = thrown({});
		looped.cause = looped;
		await expect(made.report(looped)).resolves.toBeUndefined();
		const failing = new ErrorReporter(
			{ dsn: DSN, part: 'web', environment: 'local', limit: { most: 1, everyMs: 1 } },
			{ post: () => Promise.reject(new Error('down')), now: () => 0, id: () => 'x' },
		);
		await expect(failing.report(thrown({}))).resolves.toBeUndefined();
	});
});

it('tells an environment by the names the deployments have', () => {
	expect(environmentOf('localhost')).toBe('local');
	expect(environmentOf('127.0.0.1')).toBe('local');
	expect(environmentOf('mapkiln-web-preview.nicosalm.workers.dev')).toBe('preview');
	expect(environmentOf('mapkiln.com')).toBe('production');
});
