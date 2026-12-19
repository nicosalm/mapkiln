import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Health, healthAnswer } from '../src/health';
import { HttpStatus } from '../src/http';
import { type FakeSupabase, startFakeSupabase } from './fake-supabase';

const PUBLISHABLE_KEY = 'sb_publishable_test';
const SHORT_TIMEOUT_MS = 50;
const DOWN: Health = { status: 'unavailable', unreachable: 'database' };

let supabase: FakeSupabase;
/** A server that takes every request and never answers it. */
let hanging: Server;

const at = (url: string) => ({ SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY });
const urlOf = (server: Server) => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

beforeAll(async () => {
	supabase = await startFakeSupabase();
	hanging = createServer(() => undefined);
	await new Promise<void>((resolve) => hanging.listen(0, '127.0.0.1', resolve));
});
afterAll(async () => {
	await supabase.close();
	hanging.closeAllConnections();
	await new Promise((resolve) => hanging.close(resolve));
});

describe('the realtime Worker’s health check', () => {
	it('is ok while the database answers', async () => {
		const answer = await healthAnswer(at(supabase.url));
		expect(answer.status).toBe(HttpStatus.ok);
		expect(answer.headers.get('cache-control')).toBe('no-store');
		expect(await answer.json()).toEqual({ status: 'ok' });
	});

	it('reports the database down through an outage', async () => {
		supabase.failNext(1);
		const answer = await healthAnswer(at(supabase.url));
		expect(answer.status).toBe(HttpStatus.unavailable);
		expect(await answer.json()).toEqual(DOWN);
	});

	it('reports the database down when nothing listens at its address', async () => {
		const closed = createServer();
		await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
		const url = urlOf(closed);
		await new Promise((resolve) => closed.close(resolve));
		const answer = await healthAnswer(at(url));
		expect(answer.status).toBe(HttpStatus.unavailable);
		expect(await answer.json()).toEqual(DOWN);
	});

	it('gives up on a database that hangs instead of keeping the monitor waiting', async () => {
		const answer = await healthAnswer(at(urlOf(hanging)), SHORT_TIMEOUT_MS);
		expect(answer.status).toBe(HttpStatus.unavailable);
		expect(await answer.json()).toEqual(DOWN);
	});
});
