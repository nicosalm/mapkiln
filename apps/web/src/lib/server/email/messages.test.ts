import { describe, expect, it } from 'vitest';
import {
	flagEmail,
	hookEmails,
	inviteEmail,
	SENDER,
	signInCodeEmail,
	supportEmail,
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

	describe('to support', () => {
		const feedback = {
			to: 'support@example.com',
			kind: 'feedback',
			message: 'Rivers <b>vanish</b>\nwhen I zoom out',
			username: 'ada',
			replyTo: 'ada@example.com',
			route: '/(site)/gallery',
			browser: 'Firefox',
			origin: 'https://mapkiln.com',
		} as const;
		const issueIn = (text: string) =>
			new URL(/https:\/\/github\.com\S+/.exec(text)?.[0] ?? '').searchParams;

		it('say who wrote and from where, and are replied to at their address', () => {
			const email = supportEmail(feedback);
			expect(email.subject).toBe('Feedback from @ada');
			expect(email.replyTo).toBe('ada@example.com');
			expect(email.text).toContain('From: @ada (https://mapkiln.com/u/ada)');
			expect(email.text).toContain('Page: /(site)/gallery');
			expect(email.html).toContain('Rivers &#60;b&#62;vanish&#60;/b&#62;<br>when I zoom out');
		});

		it('open an issue with the feedback and its label, naming no one', () => {
			const issue = issueIn(supportEmail(feedback).text);
			expect(issue.get('labels')).toBe('feedback');
			expect(issue.get('body')).toBe(feedback.message);
			expect(issue.toString()).not.toContain('ada');
		});

		it.each(['海', '🌋', '\ud800'])(
			'keep an issue’s address short enough for GitHub, of a long message in %j',
			(character) => {
				const message = character.repeat(2_000);
				const email = supportEmail({ ...feedback, message });
				expect(issueIn(email.text).toString().length).toBeLessThanOrEqual(6_000);
				expect(email.text).toContain(message);
			},
		);

		it('offer no issue for a message, and say where someone signed out gave no address', () => {
			expect(supportEmail({ ...feedback, kind: 'contact' }).text).not.toContain('github.com');
			const unnamed = supportEmail({ ...feedback, username: undefined, replyTo: undefined });
			expect(unnamed.subject).toBe('Feedback');
			expect(unnamed.text).toContain('Email: none given');
		});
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
