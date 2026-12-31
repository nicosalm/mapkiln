import { SITE } from '@map/shared';
import { describe, expect, it, vi } from 'vitest';
import type { Supabase } from '../supabase/types';
import type { OutgoingEmail } from './email/messages';
import { accountOf, type Sender, takeSupportMessage } from './support';

const GUEST: Sender = { address: '203.0.113.7', browser: 'Firefox', origin: 'https://mapkiln.com' };
const ADA: Sender = {
	...GUEST,
	account: { id: 'u1', username: 'ada', email: 'ada@example.com' },
};
const FEEDBACK = { kind: 'feedback', message: 'More trees' };

function parts({ refused = [] as string[], person = true } = {}) {
	const keys: string[] = [];
	return {
		keys,
		limiter: {
			limit: async ({ key }: { key: string }) => {
				keys.push(key);
				return { success: !refused.includes(key) };
			},
		},
		passesCheck: vi.fn(async (_token: string | undefined) => person),
		send: vi.fn(async (_email: OutgoingEmail) => undefined),
	};
}

describe('a message to support', () => {
	it('goes to support from the account of the session, whatever the message claims', async () => {
		const given = parts();
		const body = { ...FEEDBACK, email: 'eve@example.com', username: 'eve' };
		expect(await takeSupportMessage(body, ADA, given)).toEqual({ status: 204 });
		const email = given.send.mock.calls[0]?.[0];
		expect(email).toMatchObject({
			to: SITE.support,
			subject: 'Feedback from @ada',
			replyTo: 'ada@example.com',
		});
		expect(email?.text).not.toContain('eve');
		expect(given.keys).toEqual(['address:203.0.113.7', 'account:u1']);
		expect(given.passesCheck).not.toHaveBeenCalled();
	});

	it('is taken from someone signed out once their browser passes the check', async () => {
		const given = parts();
		const body = { ...FEEDBACK, captchaToken: 'token' };
		expect((await takeSupportMessage(body, GUEST, given)).status).toBe(204);
		expect(given.passesCheck).toHaveBeenCalledWith('token');
		const bot = parts({ person: false });
		expect((await takeSupportMessage(body, GUEST, bot)).status).toBe(403);
		expect(bot.send).not.toHaveBeenCalled();
	});

	it('is held to a few a minute for an address and for an account', async () => {
		for (const refused of ['address:203.0.113.7', 'account:u1']) {
			const given = parts({ refused: [refused] });
			expect((await takeSupportMessage(FEEDBACK, ADA, given)).status).toBe(429);
			expect(given.send).not.toHaveBeenCalled();
		}
	});

	it('needs words, and an address to reply to unless it is feedback', async () => {
		const refusals = [
			undefined,
			{ kind: 'praise', message: 'x' },
			{ ...FEEDBACK, message: '  ' },
			{ ...FEEDBACK, message: 'x'.repeat(4_001) },
			{ ...FEEDBACK, email: 'ada@example.com\r\nBcc: eve@example.com' },
			{ kind: 'contact', message: 'Where is my world?' },
		];
		for (const body of refusals) {
			const given = parts();
			const answer = await takeSupportMessage(body, GUEST, given);
			expect(answer.status).toBe(422);
			expect(answer.message).toBeTruthy();
			expect(given.send).not.toHaveBeenCalled();
		}
	});

	it('is answered as not sent where its email fails', async () => {
		const given = parts();
		given.send.mockRejectedValue(new Error('quota'));
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const answer = await takeSupportMessage(FEEDBACK, ADA, given);
		expect(answer.status).toBe(500);
		expect(answer.message).not.toContain('quota');
	});
});

describe('the account a message comes from', () => {
	const session = (claims?: { sub: string; email?: string }, profile?: { username: string }) => {
		const eq = vi.fn(() => ({ maybeSingle: async () => ({ data: profile ?? null }) }));
		const client = {
			auth: { getClaims: async () => ({ data: claims ? { claims } : null }) },
			from: () => ({ select: () => ({ eq }) }),
		} as unknown as Supabase;
		return { client, eq };
	};
	const ADAS = { sub: 'u1', email: 'ada@example.com' };

	it('is the session’s own, by its username and address', async () => {
		const { client, eq } = session(ADAS, { username: 'ada' });
		expect(await accountOf(client)).toEqual(ADA.account);
		expect(eq).toHaveBeenCalledWith('id', 'u1');
	});

	it('is no one’s where no one is signed in, or a second factor is still owed', async () => {
		expect(await accountOf(undefined)).toBeUndefined();
		expect(await accountOf(session().client)).toBeUndefined();
		expect(await accountOf(session(ADAS).client)).toBeUndefined();
	});
});
