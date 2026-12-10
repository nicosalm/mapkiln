// The marks on the signed-in account's avatar (PLAN D91), asked of the server once for each
// account, and again where one may have changed: staff is known to the server alone. Until the
// answer, the avatar carries the marks this browser last saw on that account.
import { isMark, type Mark } from './marks';
import { rememberedAccount, rememberMarks } from './remembered';

export const OWN_MARKS_API = '/api/account/marks';

class OwnMarks {
	value = $state<Mark[]>([]);
	#accountId: string | undefined;

	/** Reads them for the account signed in, once; what comes back for another account is dropped. */
	async read(accountId: string, send: typeof fetch = fetch): Promise<void> {
		if (this.#accountId === accountId) return;
		this.#accountId = accountId;
		const kept = rememberedAccount();
		this.value = kept?.id === accountId ? kept.marks : [];
		await this.#ask(accountId, send);
	}

	/** Reads them again, keeping those shown until the answer: a purchase just confirmed. */
	async refresh(accountId: string, send: typeof fetch = fetch): Promise<void> {
		this.#accountId = accountId;
		await this.#ask(accountId, send);
	}

	async #ask(accountId: string, send: typeof fetch) {
		const response = await send(OWN_MARKS_API).catch(() => undefined);
		const body = (await response?.json().catch(() => undefined)) as
			| { marks?: unknown[] }
			| undefined;
		if (this.#accountId !== accountId || !Array.isArray(body?.marks)) return;
		this.value = body.marks.filter(isMark);
		rememberMarks(accountId, this.value);
	}
}

export const ownMarks = new OwnMarks();
