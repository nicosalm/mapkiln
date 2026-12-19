import { describe, expect, it } from 'vitest';
import type { Supabase } from '../supabase/types';
import { type Health, healthAnswer } from './health';

type Answer = { data: unknown; error: { message: string } | null };

/** Supabase answering every call as `answer` does, given the call's abort signal. */
const answering = (answer: (signal: AbortSignal) => Promise<Answer>) =>
	({ rpc: () => ({ abortSignal: answer }) }) as unknown as Supabase;

/** A database that never answers, and lets go only when the call is aborted. */
const hanging = answering(
	(signal) =>
		new Promise((resolve) =>
			signal.addEventListener('abort', () =>
				resolve({ data: null, error: { message: 'aborted' } }),
			),
		),
);

const SHORT_TIMEOUT_MS = 10;
const DOWN: Health = { status: 'unavailable', unreachable: 'database' };

async function read(answer: Response) {
	return {
		status: answer.status,
		body: await answer.json(),
		cache: answer.headers.get('cache-control'),
	};
}

describe('the health check', () => {
	it('is ok while the database answers', async () => {
		const answer = await healthAnswer(answering(async () => ({ data: {}, error: null })));
		expect(await read(answer)).toEqual({ status: 200, body: { status: 'ok' }, cache: 'no-store' });
	});

	it('reports the database down when it refuses, cannot be reached or there is none', async () => {
		for (const supabase of [
			answering(async () => ({ data: null, error: { message: 'connection refused' } })),
			answering(async () => {
				throw new TypeError('fetch failed');
			}),
			undefined,
		]) {
			expect(await read(await healthAnswer(supabase))).toEqual({
				status: 503,
				body: DOWN,
				cache: 'no-store',
			});
		}
	});

	it('gives up on a database that hangs instead of keeping the monitor waiting', async () => {
		const answer = await healthAnswer(hanging, SHORT_TIMEOUT_MS);
		expect(answer.status).toBe(503);
		expect(await answer.json()).toEqual(DOWN);
	});
});
