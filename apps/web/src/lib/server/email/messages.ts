// The emails MapKiln sends (PLAN D93): only when something happened to the person. Each has plain
// text and HTML; every name a person chose is escaped before it goes into the HTML.
import { SITE } from '@map/shared';
import { z } from 'zod';

export const SENDER = { email: `no-reply@${SITE.domain}`, name: SITE.name } as const;

export interface OutgoingEmail {
	to: string;
	subject: string;
	text: string;
	html: string;
}

function escapeHtml(text: string): string {
	return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** A subject is one header line: a name a person chose may hold line breaks, which would end it. */
function oneLine(text: string): string {
	return text.replace(/\s+/g, ' ').trim();
}

/** An email client reads no stylesheet and no custom property, so the frame's few styles are written in. */
const BODY_STYLE = 'font-family:system-ui,sans-serif;color:#1f2328;line-height:1.5';
const CODE_STYLE = 'font-size:28px;font-weight:600;letter-spacing:4px';

/** The frame every email shares: the site's face, no images, nothing that tracks. */
function page(paragraphs: string[], code?: string): string {
	const body = paragraphs.map((paragraph) => `<p>${paragraph}</p>`);
	if (code) body.splice(1, 0, `<p style="${CODE_STYLE}">${escapeHtml(code)}</p>`);
	return `<!doctype html><html lang="en"><body style="${BODY_STYLE}">${body.join('')}</body></html>`;
}

/** A sign-in code (PLAN D53), for a new account or a returning one. */
export function signInCodeEmail(to: string, code: string): OutgoingEmail {
	const lines = [
		`Your ${SITE.name} sign-in code is:`,
		'Enter it on the page you asked from. It works once, for the next hour.',
		'If you did not ask to sign in, you can ignore this email.',
	];
	return {
		to,
		subject: `Your ${SITE.name} sign-in code`,
		text: `${lines[0]}\n\n${code}\n\n${lines.slice(1).join('\n\n')}\n`,
		html: page(lines, code),
	};
}

/** A code to confirm a change of email address, sent to the address it concerns. */
export function emailChangeCodeEmail(
	to: string,
	code: string,
	address: 'current' | 'new',
): OutgoingEmail {
	const lines = [
		address === 'new'
			? `To make this your ${SITE.name} account's email, enter this code:`
			: `To move your ${SITE.name} account to a new email, enter this code:`,
		'It works once, for the next hour.',
		'If you did not ask for this, you can ignore this email; nothing changes without the code.',
	];
	return {
		to,
		subject: `Your ${SITE.name} code to change your email`,
		text: `${lines[0]}\n\n${code}\n\n${lines.slice(1).join('\n\n')}\n`,
		html: page(lines, code),
	};
}

/** An invite to a world by email (PLAN D15): its link joins only someone signed in as `to`. */
export function inviteEmail(invite: {
	to: string;
	inviterName: string;
	worldName: string;
	role: 'editor' | 'viewer';
	link: string;
}): OutgoingEmail {
	const can = invite.role === 'editor' ? 'edit' : 'view';
	const lines = (written: (text: string) => string) => [
		`${written(invite.inviterName)} invited you to ${can} “${written(invite.worldName)}” on ${SITE.name}.`,
		`Open the world: ${written(invite.link)}`,
		`Sign in with this email address (${written(invite.to)}) to join it. If you did not expect this, you can ignore this email.`,
	];
	const html = lines(escapeHtml);
	html[1] = `<a href="${escapeHtml(invite.link)}">Open “${escapeHtml(invite.worldName)}”</a>`;
	return {
		to: invite.to,
		subject: oneLine(`${invite.inviterName} invited you to “${invite.worldName}” on ${SITE.name}`),
		text: `${lines((text) => text).join('\n\n')}\n`,
		html: page(html),
	};
}

/**
 * A world's first flag in the gallery, for staff (PLAN D130): which world, why, and where to
 * review it. It names no one who flagged it.
 */
export function flagEmail(flag: {
	to: string;
	worldName: string;
	kind: string;
	note: string;
	reviewLink: string;
}): OutgoingEmail {
	const lines = (written: (text: string) => string) => [
		`“${written(flag.worldName)}” was flagged in the gallery as ${written(flag.kind.toLowerCase())}. It stays listed until staff review it.`,
		...(flag.note ? [`Note: ${written(flag.note)}`] : []),
		`Review it: ${written(flag.reviewLink)}`,
	];
	return {
		to: flag.to,
		subject: oneLine(`“${flag.worldName}” was flagged in the gallery`),
		text: `${lines((text) => text).join('\n\n')}\n`,
		html: page(lines(escapeHtml)),
	};
}

/** Tells staff of an account's first report waiting for review (PLAN D130). */
export function accountReportEmail(report: {
	to: string;
	accountName: string;
	kind: string;
	note: string;
	reviewLink: string;
}): OutgoingEmail {
	const lines = (written: (text: string) => string) => [
		`${written(report.accountName)} was reported for ${written(report.kind.toLowerCase())}. Nothing changes until staff review it.`,
		...(report.note ? [`Note: ${written(report.note)}`] : []),
		`Review it: ${written(report.reviewLink)}`,
	];
	return {
		to: report.to,
		subject: oneLine(`${report.accountName} was reported`),
		text: `${lines((text) => text).join('\n\n')}\n`,
		html: page(lines(escapeHtml)),
	};
}

/** What a takedown for copyright adds to its email (PLAN D92). */
export interface CopyrightTakedownNote {
	/** The strikes that now stand against the owner, this one among them, and how many close an account. */
	strikes: number;
	strikesToClose: number;
	/** This strike closes the account. */
	closes: boolean;
	/** The copyright policy's page, which holds the form that answers a takedown and the agent's address. */
	policyUrl: string;
}

/**
 * A world its owner listed or shared, taken down by staff (PLAN D92): what was done, why, and that
 * it stays private until the takedown is lifted. It names no one: a takedown is MapKiln staff's.
 * One for copyright says how many strikes now stand, and how to answer it.
 */
export function takedownEmail(takedown: {
	to: string;
	worldName: string;
	reason: string;
	copyright?: CopyrightTakedownNote;
}): OutgoingEmail {
	const { copyright } = takedown;
	const lines = (written: (text: string) => string) => [
		`MapKiln staff took “${written(takedown.worldName)}” down${copyright ? ' after a copyright notice' : ''}, so it is private: it is out of the gallery, and its link no longer opens it.`,
		`Why: ${written(takedown.reason)}`,
		...(copyright
			? [
					copyright.closes
						? `This is strike ${copyright.strikes} of ${copyright.strikesToClose} against your account, so the account is closed.`
						: `This is strike ${copyright.strikes} of the ${copyright.strikesToClose} that close an account.`,
					copyright.closes
						? `If the world was taken down by mistake, you can answer with a counter-notice sent to MapKiln’s designated agent: ${written(copyright.policyUrl)}`
						: `If the world was taken down by mistake, you can answer with a counter-notice, which lifts the takedown and the strike: ${written(copyright.policyUrl)}`,
				]
			: []),
		...(copyright?.closes
			? []
			: ['It stays private until staff lift the takedown. You can still open and edit it.']),
	];
	return {
		to: takedown.to,
		subject: oneLine(`“${takedown.worldName}” was taken down`),
		text: `${lines((text) => text).join('\n\n')}\n`,
		html: page(lines(escapeHtml)),
	};
}

/**
 * An owner's counter-notice, sent on to whoever sent the notice it answers (PLAN D92): a copy of
 * it, with the name and address the law has it carry, and when the takedown is lifted unless a
 * court is asked to stop it.
 */
export function counterNoticeEmail(sent: {
	to: string;
	worldName: string;
	counter: { name: string; address: string; phone: string; signature: string };
	/** The days between which the takedown is lifted, as the email writes them. */
	liftedFrom: string;
	liftedBy: string;
	policyUrl: string;
}): OutgoingEmail {
	const { counter } = sent;
	const lines = (written: (text: string) => string) => [
		`The owner of “${written(sent.worldName)}”, which MapKiln took down after your copyright notice, has answered with a counter-notice. A copy follows.`,
		`Name: ${written(counter.name)}`,
		`Address: ${written(counter.address)}`,
		`Telephone: ${written(counter.phone)}`,
		`Signed: ${written(counter.signature)}`,
		'By signing, the owner states under penalty of perjury a good-faith belief that the world was taken down by mistake or because it was misidentified; consents to the jurisdiction of the federal district court for the district that address is in or, if it is outside the United States, for any judicial district in which MapKiln may be found; and will accept service of process from you or your agent.',
		`MapKiln lifts the takedown between ${written(sent.liftedFrom)} and ${written(sent.liftedBy)}, unless you tell its designated agent before then that you have filed an action seeking a court order to restrain the infringement. The agent’s address: ${written(sent.policyUrl)}`,
	];
	return {
		to: sent.to,
		subject: oneLine(`A counter-notice for “${sent.worldName}”`),
		text: `${lines((text) => text).join('\n\n')}\n`,
		html: page(lines(escapeHtml)),
	};
}

const HookPayloadSchema = z.object({
	user: z.object({ email: z.string(), new_email: z.string().optional() }),
	email_data: z.object({
		token: z.string(),
		token_new: z.string().optional().default(''),
		email_action_type: z.string(),
	}),
});

/**
 * The emails Supabase's send-email hook asks for, by its `email_action_type`. MapKiln signs in
 * by code alone, so a code, a link to confirm or one to recover all come as a code; a change of
 * email sends a code to each address concerned. Notices it may send of its own accord, which are
 * off, send nothing.
 */
export function hookEmails(payload: unknown): OutgoingEmail[] | undefined {
	const parsed = HookPayloadSchema.safeParse(payload);
	if (!parsed.success) return undefined;
	const { user, email_data: data } = parsed.data;
	switch (data.email_action_type) {
		case 'magiclink':
		case 'signup':
		case 'email':
		case 'recovery':
		case 'reauthentication':
			return [signInCodeEmail(user.email, data.token)];
		case 'email_change': {
			// Supabase names these in reverse for backward compatibility: `token` goes to the
			// current address and `token_new` to the new one.
			const emails = [];
			if (data.token) emails.push(emailChangeCodeEmail(user.email, data.token, 'current'));
			if (data.token_new && user.new_email)
				emails.push(emailChangeCodeEmail(user.new_email, data.token_new, 'new'));
			return emails;
		}
		default:
			return [];
	}
}
