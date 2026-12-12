// The ways to sign in (PLAN D53): which ones this deployment's Supabase has turned on, so the
// sign-in page offers those and no others, and which one this browser used last.
import { z } from 'zod';

export const PROVIDERS = ['google', 'github'] as const;
export type Provider = (typeof PROVIDERS)[number];
export type SignInMethod = Provider | 'passkey' | 'email';

export interface EnabledMethods {
	providers: Provider[];
	passkey: boolean;
	email: boolean;
}

const NONE: EnabledMethods = { providers: [], passkey: false, email: false };

const SettingsSchema = z.object({
	external: z.record(z.string(), z.boolean()),
	passkeys_enabled: z.boolean().optional(),
});

/** The sign-in page waits this long for Supabase to say which ways are on, and no longer. */
const SETTINGS_WAIT_MS = 4_000;
/** The ways this browser last read as turned on (PLAN D117). */
const ENABLED_KEY = 'mapkiln:sign-in-methods';

const KeptMethods = z.object({
	providers: z.array(z.enum(PROVIDERS)),
	passkey: z.boolean(),
	email: z.boolean(),
});

/**
 * The ways this browser last read as turned on, for the sign-in page to draw at once while they
 * are read again; none where nothing is kept.
 */
export function rememberedMethods(): EnabledMethods | undefined {
	try {
		const kept = KeptMethods.safeParse(JSON.parse(localStorage.getItem(ENABLED_KEY) ?? 'null'));
		return kept.success ? kept.data : undefined;
	} catch {
		return undefined;
	}
}

function rememberMethods(methods: EnabledMethods): void {
	try {
		localStorage.setItem(ENABLED_KEY, JSON.stringify(methods));
	} catch {
		// Without storage the page reads them afresh each visit, as it did before.
	}
}

/**
 * Reads the sign-in methods Supabase has turned on, and keeps them for the next visit. Where it
 * cannot be reached in time: those kept from the last visit, or none.
 */
export async function enabledMethods(
	config: { url: string; publishableKey: string },
	fetcher: typeof fetch = fetch,
): Promise<EnabledMethods> {
	try {
		const response = await fetcher(`${config.url}/auth/v1/settings`, {
			headers: { apikey: config.publishableKey },
			signal: AbortSignal.timeout(SETTINGS_WAIT_MS),
		});
		const settings = SettingsSchema.parse(await response.json());
		const methods = {
			providers: PROVIDERS.filter((provider) => settings.external[provider]),
			passkey: settings.passkeys_enabled ?? false,
			email: settings.external.email ?? false,
		};
		rememberMethods(methods);
		return methods;
	} catch {
		return rememberedMethods() ?? NONE;
	}
}

/** Remembers which way was last used here, never the email (PLAN D53). */
const LAST_USED_KEY = 'mapkiln:last-sign-in';
/** The way being tried in this tab, kept across the redirect to a provider and back. */
const ATTEMPT_KEY = 'mapkiln:sign-in-attempt';
const METHODS: readonly SignInMethod[] = [...PROVIDERS, 'passkey', 'email'];
const isMethod = (value: unknown): value is SignInMethod => METHODS.includes(value as SignInMethod);

export function lastUsedMethod(): SignInMethod | undefined {
	try {
		const value = localStorage.getItem(LAST_USED_KEY);
		return isMethod(value) ? value : undefined;
	} catch {
		return undefined;
	}
}

export function rememberAttempt(method: SignInMethod): void {
	try {
		sessionStorage.setItem(ATTEMPT_KEY, method);
	} catch {
		// Without storage the mark is simply not kept.
	}
}

/** Once signed in, the way that was being tried becomes the one last used. */
export function confirmAttempt(): void {
	try {
		const method = sessionStorage.getItem(ATTEMPT_KEY);
		sessionStorage.removeItem(ATTEMPT_KEY);
		if (isMethod(method)) localStorage.setItem(LAST_USED_KEY, method);
	} catch {
		// As above.
	}
}

export function forgetAttempt(): void {
	try {
		sessionStorage.removeItem(ATTEMPT_KEY);
	} catch {
		// As above.
	}
}
