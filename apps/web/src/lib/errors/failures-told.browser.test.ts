import { expect, it, onTestFinished, vi } from 'vitest';
import { errorOf, startTellingFailures, tellFailure, tellOfWorker } from './failures-told';

const DSN = 'https://key@errors.example/3';

// One test, in order: the page has one ear for its failures, and once it listens it goes on.
it('tells nothing until it is started, then what was held and what comes after, by the route it was on', async () => {
	const posted: { url: string; body: string; init: RequestInit }[] = [];
	const passed = globalThis.fetch;
	vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
		if (!url.startsWith('https://errors.example/')) return passed(url, init);
		posted.push({ url, body: String(init.body), init });
		return Promise.resolve(new Response());
	});
	onTestFinished(() => {
		vi.unstubAllGlobals();
	});

	tellFailure(new Error('Before anything listens'), 'waking');
	let route = '/w/[id]';
	startTellingFailures(DSN, () => route);
	tellFailure(new Error('Before the reporter is read'), 'drawing the map');
	route = '/worlds';
	expect(posted).toEqual([]);

	await expect.poll(() => posted.length).toBe(1);
	const [first] = posted;
	expect(first?.url).toContain('/api/3/envelope/');
	expect(first?.init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
	expect(JSON.parse(first?.body.split('\n')[2] ?? '')).toMatchObject({
		transaction: '/w/[id]',
		environment: 'local',
		tags: { part: 'browser', during: 'drawing the map' },
		exception: { values: [{ value: 'Before the reporter is read' }] },
	});

	const worker = new EventTarget();
	tellOfWorker(worker as Worker, 'running the engine');
	const place = { filename: `${location.origin}/_app/engine.js`, lineno: 4, colno: 2 };
	worker.dispatchEvent(
		new ErrorEvent('error', { message: 'Uncaught RangeError: Too deep', ...place }),
	);
	await expect.poll(() => posted.length).toBe(2);
	expect(JSON.parse(posted[1]?.body.split('\n')[2] ?? '')).toMatchObject({
		transaction: '/worlds',
		exception: {
			values: [
				{
					type: 'RangeError',
					value: 'Too deep',
					stacktrace: { frames: [{ lineno: 4, colno: 2 }] },
				},
			],
		},
	});
});

it('reads an error event for its error, or for its words and its place', () => {
	const error = new Error('Thrown');
	expect(errorOf(new ErrorEvent('error', { error, message: 'Uncaught Error: Thrown' }))).toBe(
		error,
	);
	expect(errorOf(new ErrorEvent('error', { message: 'Script error.' }))).toMatchObject({
		name: 'Error',
		message: 'Script error.',
	});
});
