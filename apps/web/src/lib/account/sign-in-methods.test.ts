import { describe, expect, it, vi } from 'vitest';
import { enabledMethods } from './sign-in-methods';

const CONFIG = { url: 'http://supabase.test', publishableKey: 'sb_publishable_test' };

function settings(body: unknown) {
	return vi.fn().mockResolvedValue(new Response(JSON.stringify(body))) as unknown as typeof fetch;
}

describe('enabled sign-in methods', () => {
	it('offers the providers and passkeys Supabase has turned on, and no others', async () => {
		const fetcher = settings({
			external: { google: false, github: true, email: true, apple: true },
			passkeys_enabled: true,
		});
		expect(await enabledMethods(CONFIG, fetcher)).toEqual({
			providers: ['github'],
			passkey: true,
			email: true,
		});
		expect(fetcher).toHaveBeenCalledWith('http://supabase.test/auth/v1/settings', {
			headers: { apikey: 'sb_publishable_test' },
		});
	});

	it('offers nothing when the settings cannot be read', async () => {
		const failing = vi.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
		const none = { providers: [], passkey: false, email: false };
		expect(await enabledMethods(CONFIG, failing)).toEqual(none);
		expect(await enabledMethods(CONFIG, settings({ nonsense: true }))).toEqual(none);
	});
});
