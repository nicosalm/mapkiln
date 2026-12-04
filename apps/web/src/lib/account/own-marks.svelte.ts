// The marks on the signed-in account's avatar (PLAN D91), asked of the server once for each
// account: staff is known to the server alone.
import { isMark, type Mark } from './marks';

export const OWN_MARKS_API = '/api/account/marks';

class OwnMarks {
	value = $state<Mark[]>([]);
	#accountId: string | undefined;

	/** Reads them for the account signed in, once; what comes back for another account is dropped. */
	async read(accountId: string, send: typeof fetch = fetch): Promise<void> {
		if (this.#accountId === accountId) return;
		this.#accountId = accountId;
		this.value = [];
		const response = await send(OWN_MARKS_API).catch(() => undefined);
		const body = (await response?.json().catch(() => undefined)) as
			| { marks?: unknown[] }
			| undefined;
		if (this.#accountId === accountId && Array.isArray(body?.marks))
			this.value = body.marks.filter(isMark);
	}
}

export const ownMarks = new OwnMarks();
