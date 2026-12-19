import { describe, expect, it } from 'vitest';
import {
	counterNoticeEmail,
	flagEmail,
	hookEmails,
	inviteEmail,
	SENDER,
	signInCodeEmail,
	takedownEmail,
} from './messages';

const payload = (type: string, extra: Record<string, unknown> = {}) => ({
	user: { email: 'ada@example.com', ...extra },
	email_data: {
		token: '123456',
		token_hash: 'h',
		redirect_to: '',
		site_url: '',
		token_new: '',
		token_hash_new: '',
		email_action_type: type,
	},
});

describe('emails', () => {
	it('tell staff of a world’s first flag, why and where to review it, escaping what anyone may write', () => {
		const email = flagEmail({
			to: 'staff@example.com',
			worldName: 'Holt <b>',
			kind: 'Offensive',
			note: 'Slurs in the place names.',
			reviewLink: 'https://mapkiln.com/admin/flags',
		});
		expect(email.to).toBe('staff@example.com');
		expect(email.subject).toBe('“Holt <b>” was flagged in the gallery');
		expect(email.text).toContain('flagged in the gallery as offensive');
		expect(email.text).toContain('Note: Slurs in the place names.');
		expect(email.text).toContain('https://mapkiln.com/admin/flags');
		expect(email.html).toContain('Holt &#60;b&#62;');
		expect(
			flagEmail({ ...email, worldName: 'Holt', kind: 'Spam', note: '', reviewLink: 'x' }).text,
		).not.toContain('Note:');
	});

	it('come from no-reply at the site’s domain', () => {
		expect(SENDER).toEqual({ email: 'no-reply@mapkiln.com', name: 'MapKiln' });
	});

	it('give a sign-in code in the text and the HTML', () => {
		const email = signInCodeEmail('ada@example.com', '123456');
		expect(email.subject).toBe('Your MapKiln sign-in code');
		expect(email.text).toContain('123456');
		expect(email.html).toContain('123456');
	});

	it('send a code for every way Supabase asks to sign someone in', () => {
		for (const type of ['magiclink', 'signup', 'email', 'recovery', 'reauthentication']) {
			const [email, ...rest] = hookEmails(payload(type)) ?? [];
			expect(rest).toEqual([]);
			expect(email?.to).toBe('ada@example.com');
			expect(email?.text).toContain('123456');
		}
	});

	it('send a change of email a code at each address, the reversed names read right', () => {
		const emails = hookEmails({
			...payload('email_change', { new_email: 'ada@new.example' }),
			email_data: { ...payload('email_change').email_data, token: '111111', token_new: '222222' },
		});
		expect(emails?.map((email) => [email.to, email.text.match(/\d{6}/)?.[0]])).toEqual([
			['ada@example.com', '111111'],
			['ada@new.example', '222222'],
		]);
	});

	it('send nothing for notices, and refuse what is not a payload', () => {
		expect(hookEmails(payload('password_changed_notification'))).toEqual([]);
		expect(hookEmails({ user: {} })).toBeUndefined();
	});

	it('escape every name a person chose in an invite’s HTML', () => {
		const email = inviteEmail({
			to: 'bo@example.com',
			inviterName: '<b>Ada</b>',
			worldName: 'Aldmere & "Isles"',
			role: 'editor',
			link: 'https://mapkiln.com/join#tok',
		});
		expect(email.html).not.toContain('<b>Ada</b>');
		expect(email.html).toContain('&#60;b&#62;Ada&#60;/b&#62;');
		expect(email.html).toContain('Aldmere &#38; &#34;Isles&#34;');
		expect(email.text).toContain('<b>Ada</b> invited you to edit “Aldmere & "Isles"”');
		expect(email.html).toContain('href="https://mapkiln.com/join#tok"');
	});

	it('keep an invite’s subject to one line, whatever the names hold', () => {
		const email = inviteEmail({
			to: 'bo@example.com',
			inviterName: 'Ada\r\nBcc: everyone@example.com',
			worldName: 'Holt\n\tand Wick',
			role: 'viewer',
			link: 'https://mapkiln.com/join#tok',
		});
		expect(email.subject).toBe(
			'Ada Bcc: everyone@example.com invited you to “Holt and Wick” on MapKiln',
		);
	});

	it('tell an owner their world was taken down and why, the names escaped and the subject one line', () => {
		const email = takedownEmail({
			to: 'ada@example.com',
			worldName: 'Holt\n<b>Isles</b>',
			reason: 'Hateful names',
		});
		expect(email.subject).toBe('“Holt <b>Isles</b>” was taken down');
		expect(email.text).toContain('Why: Hateful names');
		expect(email.html).toContain('&#60;b&#62;Isles');
		expect(email.html).not.toContain('<b>Isles');
		expect(email.text).not.toContain('strike');
	});

	it('say of a takedown for copyright which strike it is and how to answer it', () => {
		const note = { strikesToClose: 3, policyUrl: 'https://mapkiln.com/copyright#counter' };
		const second = takedownEmail({
			to: 'ada@example.com',
			worldName: 'Holt',
			reason: 'A notice says its coast copies the Atlas of Holt.',
			copyright: { ...note, strikes: 2, closes: false },
		});
		expect(second.text).toContain('after a copyright notice');
		expect(second.text).toContain('This is strike 2 of the 3 that close an account.');
		expect(second.text).toContain('counter-notice, which lifts the takedown and the strike');
		expect(second.text).toContain('https://mapkiln.com/copyright#counter');
		expect(second.text).toContain('You can still open and edit it.');
		const third = takedownEmail({
			to: 'ada@example.com',
			worldName: 'Holt',
			reason: 'A notice',
			copyright: { ...note, strikes: 3, closes: true },
		});
		expect(third.text).toContain(
			'This is strike 3 of 3 against your account, so the account is closed.',
		);
		expect(third.text).toContain('sent to MapKiln’s designated agent');
		expect(third.text).not.toContain('You can still open and edit it.');
	});

	it('send a counter-notice on whole, with when the takedown is lifted, every name written as text', () => {
		const email = counterNoticeEmail({
			to: 'rae@example.com',
			worldName: 'Holt',
			counter: {
				name: 'Ada <b>Lane</b>',
				address: '1 Mill Lane, Holt',
				phone: '555 0199',
				signature: 'Ada Lane',
			},
			liftedFrom: 'December 23, 2026',
			liftedBy: 'December 29, 2026',
			policyUrl: 'https://mapkiln.com/copyright#agent',
		});
		expect(email.to).toBe('rae@example.com');
		expect(email.subject).toBe('A counter-notice for “Holt”');
		for (const part of [
			'Name: Ada <b>Lane</b>',
			'Address: 1 Mill Lane, Holt',
			'Telephone: 555 0199',
			'Signed: Ada Lane',
			'between December 23, 2026 and December 29, 2026',
			'for any judicial district in which MapKiln may be found',
			'https://mapkiln.com/copyright#agent',
		]) {
			expect(email.text, part).toContain(part);
		}
		expect(email.html).toContain('Ada &#60;b&#62;Lane');
		expect(email.html).not.toContain('<b>Lane');
	});
});
