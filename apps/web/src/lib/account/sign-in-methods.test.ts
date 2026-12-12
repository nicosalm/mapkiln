import { afterEach, describe, expect, it, vi } from 'vitest';
import { enabledMethods, rememberedMethods } from './sign-in-methods';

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
			signal: expect.any(AbortSignal),
		});
	});

	it('offers nothing when the settings cannot be read', async () => {
		const failing = vi.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
		const none = { providers: [], passkey: false, email: false };
		expect(await enabledMethods(CONFIG, failing)).toEqual(none);
		expect(await enabledMethods(CONFIG, settings({ nonsense: true }))).toEqual(none);
	});

	describe('as this browser last read them', () => {
		function storage(): Storage {
			const kept = new Map<string, string>();
			return {
				getItem: (key: string) => kept.get(key) ?? null,
				setItem: (key: string, value: string) => void kept.set(key, value),
			} as unknown as Storage;
		}
		const GITHUB = { providers: ['github'], passkey: true, email: true };

		afterEach(() => vi.unstubAllGlobals());

		it('are kept once read, and stand in when the settings cannot be read', async () => {
			vi.stubGlobal('localStorage', storage());
			expect(rememberedMethods()).toBeUndefined();
			await enabledMethods(
				CONFIG,
				settings({ external: { github: true, email: true }, passkeys_enabled: true }),
			);
			expect(rememberedMethods()).toEqual(GITHUB);
			const failing = vi.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
			expect(await enabledMethods(CONFIG, failing)).toEqual(GITHUB);
		});

		it('are none where what is kept is not a list of the ways there are', () => {
			const kept = storage();
			vi.stubGlobal('localStorage', kept);
			for (const value of ['', '{', '{"providers":["apple"],"passkey":true,"email":true}']) {
				kept.setItem('mapkiln:sign-in-methods', value);
				expect(rememberedMethods(), value).toBeUndefined();
			}
		});
	});
});
