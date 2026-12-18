// Who is signed in, for every part of the app that shows it (PLAN D54). It follows Supabase's
// auth events and reads the person's profile; while the first answer is out it says so, so a
// bar never flashes a Sign in button at someone who is signed in, and names the account this
// browser last saw signed in, so a bar shows its avatar from the first frame.
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import {
	forgetAccount,
	type RememberedAccount,
	rememberAccount,
	rememberedAccount,
} from './remembered';
import { confirmAttempt } from './sign-in-methods';

export interface Account {
	id: string;
	email?: string;
	/** The display name, or the email where none is set. */
	name: string;
	/** The provider's photo, unless the person chose initials. */
	photo?: string;
	/** The name they set, if any. */
	displayName?: string;
	/** Their unique username (PLAN D125), once the profile is read. */
	username?: string;
	/** Whether the sign-in provider gave a photo, which `avatarHidden` can hide. */
	hasPhoto: boolean;
	avatarHidden: boolean;
	/** Whose photo the avatar shows: a way of signing in, or `initials` (PLAN D54). */
	avatarSource?: string;
	/** When the account was made. */
	createdAt?: string;
}

/**
 * `second-factor`: signed in with one factor by an account that has turned on two-factor, which
 * reaches nothing until it gives its code (PLAN D53).
 */
export type SessionStatus = 'loading' | 'guest' | 'second-factor' | 'signed-in' | 'unavailable';

interface ProfileRow {
	display_name: string | null;
	username: string;
	avatar_url: string | null;
	avatar_hidden: boolean;
	avatar_source: string | null;
}

/** Supabase's assurance level once both factors are given. */
const SECOND_FACTOR = 'aal2';

export class AccountSession {
	status = $state<SessionStatus>('loading');
	account = $state<Account | undefined>(undefined);
	/** While the first answer is out, the account this browser last saw signed in, if any. */
	remembered = $state<RememberedAccount | undefined>(undefined);
	private client: SupabaseClient | undefined;
	private applied = 0;
	private waiting: (() => void)[] = [];

	/** Starts following the session; later calls do nothing. */
	start(client: SupabaseClient | undefined): void {
		if (this.client || this.status === 'unavailable') return;
		if (!client) {
			this.settle('unavailable');
			return;
		}
		this.client = client;
		client.auth.onAuthStateChange((_event, session) => {
			// Supabase holds a lock while it runs this callback; reading the profile inside it
			// would wait on that lock, so the read starts once the callback has returned.
			setTimeout(() => void this.apply(client, session));
		});
	}

	/**
	 * Reads who this browser last saw signed in. A page calls it once it is in the browser, so one
	 * drawn on the server is taken up as it was drawn. A browser that holds no session, and no
	 * sign-in under way, is a guest's from the first frame (PLAN D124).
	 */
	recall(holdsSession: boolean): void {
		if (this.status !== 'loading') return;
		if (holdsSession) this.remembered = rememberedAccount();
		else this.settle('guest');
	}

	/** Resolves once it is known whether anyone is signed in. */
	settled(): Promise<void> {
		if (this.status !== 'loading') return Promise.resolve();
		return new Promise((resolve) => this.waiting.push(resolve));
	}

	/** Reads the profile again, after the person has changed it. */
	async refresh(): Promise<void> {
		const client = this.client;
		if (!client) return;
		const { data } = await client.auth.getSession();
		await this.apply(client, data.session);
	}

	/**
	 * Ends the session in this browser, and nowhere else. The session is taken out of the browser
	 * before the server is told, so it goes offline too, and with the page closed straight after:
	 * asked first, a server that did not answer left the person signed in.
	 */
	async signOut(): Promise<void> {
		await this.client?.auth.signOut({ scope: 'local' });
	}

	private async apply(client: SupabaseClient, session: Session | null) {
		const turn = ++this.applied;
		if (!session) {
			this.account = undefined;
			forgetAccount();
			this.settle('guest');
			return;
		}
		const { data: level } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
		if (turn !== this.applied) return;
		if (level?.nextLevel === SECOND_FACTOR && level.currentLevel !== SECOND_FACTOR) {
			this.account = undefined;
			forgetAccount();
			this.settle('second-factor');
			return;
		}
		confirmAttempt();
		const { user } = session;
		const { data } = await client
			.from('profiles')
			.select('display_name, username, avatar_url, avatar_hidden, avatar_source')
			.eq('id', user.id)
			.maybeSingle<ProfileRow>();
		if (turn !== this.applied) return;
		this.account = {
			id: user.id,
			email: user.email,
			name: data?.display_name ?? user.email ?? '',
			photo: data && !data.avatar_hidden ? (data.avatar_url ?? undefined) : undefined,
			displayName: data?.display_name ?? undefined,
			username: data?.username,
			hasPhoto: Boolean(data?.avatar_url),
			avatarHidden: data?.avatar_hidden ?? false,
			avatarSource: data?.avatar_source ?? undefined,
			createdAt: user.created_at,
		};
		rememberAccount({ id: user.id, name: this.account.name, photo: this.account.photo });
		this.settle('signed-in');
		// When the account was last seen, for whether people come back (PLAN D49); Postgres notes
		// it at most hourly. A query is sent once something asks for its answer.
		void client.rpc('note_seen').then(() => undefined);
	}

	private settle(status: Exclude<SessionStatus, 'loading'>) {
		this.status = status;
		this.remembered = undefined;
		for (const resolve of this.waiting.splice(0)) resolve();
	}
}

export const accountSession = new AccountSession();
