// The account this browser last saw signed in (PLAN D54), kept so a bar draws its avatar the
// moment a page loads, while Supabase has yet to say who is signed in. It holds only what the
// bar shows, and goes when the session is found to be no one's.
import { z } from 'zod';
import { isMark, type Mark } from './marks';

export interface RememberedAccount {
	id: string;
	name: string;
	photo?: string;
	marks: Mark[];
}

const STORAGE_KEY = 'mapkiln:account';

const Kept = z.object({
	id: z.string(),
	name: z.string(),
	photo: z.string().optional(),
	marks: z.array(z.unknown()),
});

/** The account kept here; none where nothing is kept or what is kept cannot be read. */
export function rememberedAccount(): RememberedAccount | undefined {
	try {
		const kept = Kept.safeParse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
		return kept.success ? { ...kept.data, marks: kept.data.marks.filter(isMark) } : undefined;
	} catch {
		return undefined;
	}
}

function keep(account: RememberedAccount): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(account));
	} catch {
		// Without storage the bar waits for the session, as it did before.
	}
}

/** Keeps who is signed in, with the marks already kept for that same account. */
export function rememberAccount(account: Omit<RememberedAccount, 'marks'>): void {
	const kept = rememberedAccount();
	keep({ ...account, marks: kept?.id === account.id ? kept.marks : [] });
}

/** Keeps the account's marks, where it is the one kept. */
export function rememberMarks(accountId: string, marks: Mark[]): void {
	const kept = rememberedAccount();
	if (kept?.id === accountId) keep({ ...kept, marks });
}

export function forgetAccount(): void {
	try {
		localStorage.removeItem(STORAGE_KEY);
	} catch {
		// As above.
	}
}
