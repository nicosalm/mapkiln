import { describe, expect, it } from 'vitest';
import {
	CloseCode,
	encodeMessage,
	PROTOCOL_VERSION,
	parseHello,
	parseServerMessage,
	REFUSAL_CLOSE_CODES,
	REFUSALS,
} from './protocol';

describe('hello', () => {
	const hello = { type: 'hello', protocol: PROTOCOL_VERSION, schema: 4, token: 'jwt' } as const;

	it('round-trips, with a member’s token or a public link', () => {
		expect(parseHello(encodeMessage(hello))).toEqual(hello);
		const visitor = {
			type: 'hello',
			protocol: PROTOCOL_VERSION,
			schema: 4,
			publicToken: 'link',
		} as const;
		expect(parseHello(encodeMessage(visitor))).toEqual(visitor);
	});

	it('refuses anything that is not a whole hello', () => {
		expect(parseHello('not json')).toBeUndefined();
		expect(parseHello(JSON.stringify({ ...hello, token: '' }))).toBeUndefined();
		expect(parseHello(JSON.stringify({ ...hello, type: 'welcome' }))).toBeUndefined();
		expect(parseHello(JSON.stringify({ type: 'hello', protocol: 1, schema: 4 }))).toBeUndefined();
		expect(parseHello(JSON.stringify({ ...hello, publicToken: 'link' }))).toBeUndefined();
	});
});

describe('server messages', () => {
	it('round-trip', () => {
		const messages = [
			{ type: 'welcome', role: 'editor', schema: 4, docBytes: 10, limitBytes: 100 },
			{ type: 'refused', reason: 'update-app' },
			{ type: 'rejected', reason: 'read-only' },
			{ type: 'stored' },
			{ type: 'role', role: 'viewer' },
		] as const;
		for (const message of messages) {
			expect(parseServerMessage(encodeMessage(message))).toEqual(message);
		}
	});

	it('refuse unknown reasons and roles', () => {
		expect(parseServerMessage(JSON.stringify({ type: 'refused', reason: 'nope' }))).toBeUndefined();
		expect(
			parseServerMessage(
				JSON.stringify({ type: 'welcome', role: 'admin', schema: 4, docBytes: 0, limitBytes: 1 }),
			),
		).toBeUndefined();
	});
});

/** The close codes WebSocket leaves to applications (RFC 6455 §7.4.2). */
const APPLICATION_CODES = { first: 4000, last: 4999 };

it('gives every refusal a close code of its own in the application range', () => {
	const codes = REFUSALS.map((reason) => REFUSAL_CLOSE_CODES[reason]);
	expect(new Set(codes).size).toBe(codes.length);
	for (const code of Object.values(CloseCode)) {
		expect(code).toBeGreaterThanOrEqual(APPLICATION_CODES.first);
		expect(code).toBeLessThanOrEqual(APPLICATION_CODES.last);
	}
});
