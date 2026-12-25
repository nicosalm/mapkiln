import { describe, expect, it } from 'vitest';
import {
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
	});
});
