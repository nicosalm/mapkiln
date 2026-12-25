// The account this browser last saw signed in (PLAN D54), kept so a bar draws its avatar the
// moment a page loads, while Supabase has yet to say who is signed in. It holds only what the
// bar shows, and goes when the session is found to be no one's. What a page keeps for the account
// to draw from the first frame (its worlds, PLAN D124) lies beside it, and goes with it.
import { z } from 'zod';
import { kept } from '../kept';
import { isMark, type Mark } from './marks';

export interface RememberedAccount {
	id: string;
	name: string;
	/** The name others may see, where one was chosen: `name` may be the email address. */
	displayName?: string;
	photo?: string;
	marks: Mark[];
}

const STORAGE_KEY = 'mapkiln:account';
/** What a page keeps for the account is kept under a key that begins with this, and goes with the account. */
export const ACCOUNT_KEPT_PREFIX = 'mapkiln:account:';

const Kept = z.object({
	id: z.string(),
	name: z.string(),
	displayName: z.string().optional(),
	photo: z.string().optional(),
	marks: z.array(z.unknown()),
});

const record = kept(STORAGE_KEY, Kept);

/** The account kept here; none where nothing is kept or what is kept cannot be read. */
export function rememberedAccount(): RememberedAccount | undefined {
	const found = record.read();
	return found && { ...found, marks: found.marks.filter(isMark) };
}

/** Keeps who is signed in, with the marks and all else already kept for that same account. */
export function rememberAccount(account: Omit<RememberedAccount, 'marks'>): void {
	const known = rememberedAccount();
	if (known && known.id !== account.id) forgetKept();
	record.keep({ ...account, marks: known?.id === account.id ? known.marks : [] });
}

/** Keeps the account's marks, where it is the one kept. */
export function rememberMarks(accountId: string, marks: Mark[]): void {
	const known = rememberedAccount();
	if (known?.id === accountId) record.keep({ ...known, marks });
}

function forgetKept(): void {
	try {
		const keys = Array.from({ length: localStorage.length }, (_, at) => localStorage.key(at));
		for (const key of keys) {
			if (key?.startsWith(ACCOUNT_KEPT_PREFIX)) localStorage.removeItem(key);
		}
	} catch {
		// As above.
	}
}

export function forgetAccount(): void {
	record.forget();
	forgetKept();
}
