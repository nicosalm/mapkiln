// What a person changes about their own account (PLAN D53, D54): their name, initials in place of
// a photo, and their passkeys. The ways they sign in are read from their Supabase user.
import type { PasskeyListItem, SupabaseClient, UserIdentity } from '@supabase/supabase-js';
import { DISPLAY_NAME_MAX_LENGTH } from './limits';

export interface ProfileChange {
	displayName: string;
	avatarHidden: boolean;
}

export interface SignInIdentity {
	provider: string;
	email?: string;
}

const SAVE_FAILED = 'That did not save. Try again.';
const PASSKEY_FAILED = 'The passkey was not added. Try again.';
/** A person closing the browser's passkey prompt is not an error worth a message. */
const CANCELLED_PASSKEY = 'NotAllowedError';

export class AccountSettings {
	identities = $state<SignInIdentity[]>([]);
	passkeys = $state<PasskeyListItem[]>([]);
	error = $state<string | undefined>(undefined);
	busy = $state(false);

	constructor(
		private readonly client: SupabaseClient,
		private readonly userId: string,
		/** Called once the profile has changed, so every bar shows the new name. */
		private readonly onProfileSaved: () => Promise<void>,
	) {}

	async load(): Promise<void> {
		const [{ data: user }, { data: passkeys }] = await Promise.all([
			this.client.auth.getUser(),
			this.client.auth.passkey.list(),
		]);
		this.identities = (user.user?.identities ?? []).map(toIdentity);
		this.passkeys = passkeys ?? [];
	}

	async saveProfile(change: ProfileChange): Promise<void> {
		const name = change.displayName.trim().slice(0, DISPLAY_NAME_MAX_LENGTH);
		await this.run(SAVE_FAILED, async () => {
			const { error } = await this.client
				.from('profiles')
				.update({ display_name: name || null, avatar_hidden: change.avatarHidden })
				.eq('id', this.userId);
			if (error) return false;
			await this.onProfileSaved();
			return true;
		});
	}

	async addPasskey(): Promise<void> {
		await this.run(PASSKEY_FAILED, async () => {
			try {
				const { error } = await this.client.auth.registerPasskey();
				if (error) return error.name === CANCELLED_PASSKEY;
			} catch (error) {
				if (!(error instanceof Error && error.name === CANCELLED_PASSKEY)) return false;
			}
			await this.loadPasskeys();
			return true;
		});
	}

	async removePasskey(passkeyId: string): Promise<void> {
		await this.run(SAVE_FAILED, async () => {
			const { error } = await this.client.auth.passkey.delete({ passkeyId });
			if (error) return false;
			await this.loadPasskeys();
			return true;
		});
	}

	private async loadPasskeys() {
		const { data } = await this.client.auth.passkey.list();
		this.passkeys = data ?? [];
	}

	/** Runs a change; `attempt` returns whether it worked, and a failure says `failure`. */
	private async run(failure: string, attempt: () => Promise<boolean>) {
		this.busy = true;
		this.error = undefined;
		try {
			if (!(await attempt())) this.error = failure;
		} catch {
			this.error = failure;
		} finally {
			this.busy = false;
		}
	}
}

function toIdentity(identity: UserIdentity): SignInIdentity {
	const email = identity.identity_data?.email;
	return { provider: identity.provider, email: typeof email === 'string' ? email : undefined };
}
