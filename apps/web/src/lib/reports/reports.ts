// Reports, as the person sending one meets them (PLAN D86, D130): of a world, its reasons those
// a world is flagged for, a copyright claim among them, which is sent as a copyright notice; of
// a person, their photo, their name, impersonation or spam. Each reason says what it covers.
import { FLAG_KINDS, type FlagKind, flagWorld } from '../gallery/flags';
import { ShownError } from '../worlds/cloud';

export type ReportTarget =
	| { kind: 'world'; id: string; name: string }
	| { kind: 'account'; id: string; name: string };

export const ACCOUNT_REPORT_KINDS = ['photo', 'name', 'impersonation', 'spam'] as const;
export type AccountReportKind = (typeof ACCOUNT_REPORT_KINDS)[number];

export interface Reason {
	label: string;
	says: string;
}

export const WORLD_REASONS: Record<FlagKind, Reason> = {
	offensive: {
		label: 'Inappropriate content',
		says: 'Hateful, sexual or violent names, descriptions or drawings.',
	},
	spam: { label: 'Spam', says: 'Listed to advertise, or to send people somewhere else.' },
	copyright: {
		label: 'Copyright',
		says: 'It copies a work whose rights you hold. You send a copyright notice.',
	},
	other: { label: 'Something else', says: 'Something else that breaks the terms.' },
};

export const ACCOUNT_REASONS: Record<AccountReportKind, Reason> = {
	photo: { label: 'Inappropriate photo', says: 'Hateful, sexual or violent.' },
	name: { label: 'Inappropriate name', says: 'Hateful, sexual or violent.' },
	impersonation: { label: 'Impersonation', says: 'Pretends to be someone else, or MapKiln.' },
	spam: { label: 'Spam', says: 'Made to advertise, or to send people somewhere else.' },
};

/** The reasons a target is reported for, in the order they are offered. */
export function reasonsOf(target: ReportTarget): readonly (FlagKind | AccountReportKind)[] {
	return target.kind === 'world' ? FLAG_KINDS : ACCOUNT_REPORT_KINDS;
}

export function reasonOf(target: ReportTarget, kind: string): Reason | undefined {
	const reasons: Record<string, Reason> = target.kind === 'world' ? WORLD_REASONS : ACCOUNT_REASONS;
	return reasons[kind];
}

/** The reason that is answered by a copyright notice rather than a report. */
export const NOTICE_REASON = 'copyright';

export const reportAccountPath = (accountId: string) => `/api/accounts/${accountId}/report`;

export function isAccountReportKind(value: unknown): value is AccountReportKind {
	return ACCOUNT_REPORT_KINDS.some((kind) => kind === value);
}

/** Sends a report of a world or a person; a refusal comes back as words for the person. */
export async function sendReport(
	target: ReportTarget,
	kind: string,
	note: string,
	send: typeof fetch = fetch,
): Promise<void> {
	if (target.kind === 'world') {
		if (!FLAG_KINDS.some((flagKind) => flagKind === kind))
			throw new Error(`No world is reported for ${kind}`);
		return flagWorld(target.id, kind as FlagKind, note, send);
	}
	const response = await send(reportAccountPath(target.id), {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ kind, note }),
	});
	if (response.ok) return;
	const said = (await response.json().catch(() => undefined)) as { message?: string } | undefined;
	if (said?.message) throw new ShownError(said.message);
	throw new Error(`Reporting answered ${response.status}`);
}
