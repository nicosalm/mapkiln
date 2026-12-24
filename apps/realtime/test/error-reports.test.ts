import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { reportFailure, reporting } from '../src/error-reports';

const WORLD_ID = '7814eae4-c298-4bfd-8c27-d7aa6067d2c6';
const received: { path: string; body: string }[] = [];
let server: Server;
let dsn = '';

const env = () => ({
	ERROR_REPORTS_DSN: dsn,
	APP_URL: 'https://mapkiln-web-preview.example.dev',
	CF_VERSION_METADATA: { id: 'version-1' },
});
const last = () => JSON.parse(received.at(-1)?.body.split('\n')[2] ?? '{}');

beforeAll(async () => {
	server = createServer((request, response) => {
		let body = '';
		request.on('data', (chunk) => {
			body += chunk;
		});
		request.on('end', () => {
			received.push({ path: request.url ?? '', body });
			response.end('{}');
		});
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	dsn = `http://key@127.0.0.1:${(server.address() as AddressInfo).port}/2`;
});
afterAll(async () => {
	await new Promise((resolve) => server.close(resolve));
});
beforeEach(() => {
	received.length = 0;
});

it('sends nothing where the deployment names no error server', async () => {
	await reportFailure({ APP_URL: 'http://localhost:4173' }, new Error('Unsent'), 'testing');
	expect(received).toEqual([]);
});

it('tells what failed and what was being done, without the world it failed for', async () => {
	await reportFailure(env(), new Error(`No room for ${WORLD_ID}`), 'keeping a version');
	expect(received).toHaveLength(1);
	expect(received[0]?.path).toContain('/api/2/envelope/');
	expect(received[0]?.body).not.toContain(WORLD_ID);
	expect(last()).toMatchObject({
		environment: 'preview',
		release: 'version-1',
		tags: { part: 'realtime', during: 'keeping a version' },
	});
});

it('tells of what a piece of work throws, and throws it on', async () => {
	const failed = new Error('The room broke');
	await expect(reporting(env(), 'hearing a message', () => Promise.reject(failed))).rejects.toBe(
		failed,
	);
	expect(last().exception.values[0].value).toBe('The room broke');
	await expect(reporting(env(), 'hearing a message', () => 7)).resolves.toBe(7);
	expect(received).toHaveLength(1);
});
