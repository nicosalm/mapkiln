import { describe, expect, it, vi } from 'vitest';
import { passesTurnstile } from './turnstile';

const answering = (answer: () => Response) => vi.fn<typeof fetch>(async () => answer());

describe('the check against bots', () => {
	it('passes the token Cloudflare passes, and no other', async () => {
		const ask = answering(() => Response.json({ success: true }));
		expect(await passesTurnstile('secret', 'token', '203.0.113.7', ask)).toBe(true);
		expect(JSON.parse(String(ask.mock.calls[0]?.[1]?.body))).toEqual({
			secret: 'secret',
			response: 'token',
			remoteip: '203.0.113.7',
		});
		const refused = answering(() => Response.json({ success: false }));
		expect(await passesTurnstile('secret', 'token', '203.0.113.7', refused)).toBe(false);
	});

	it('passes nothing where there is no token, or no answer to read', async () => {
		const ask = answering(() => new Response('unavailable', { status: 503 }));
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		expect(await passesTurnstile('secret', undefined, '203.0.113.7', ask)).toBe(false);
		expect(ask).not.toHaveBeenCalled();
		expect(await passesTurnstile('secret', 'token', '203.0.113.7', ask)).toBe(false);
	});
});
