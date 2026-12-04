// One's karma (PLAN D86): the votes on the worlds one lists, read as the account menu first shows
// and again whenever it opens, since others' votes come in meanwhile.
import type { SupabaseClient } from '@supabase/supabase-js';
import { myKarma } from './gallery';

class Karma {
	value = $state<number | undefined>(undefined);
	#accountId: string | undefined;

	/** Reads it for the account signed in; what comes back for an account no longer signed in is dropped. */
	async refresh(client: SupabaseClient, accountId: string): Promise<void> {
		if (this.#accountId !== accountId) {
			this.#accountId = accountId;
			this.value = undefined;
		}
		const value = await myKarma(client).catch(() => undefined);
		if (value !== undefined && this.#accountId === accountId) this.value = value;
	}
}

export const karma = new Karma();
