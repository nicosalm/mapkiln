import { describe, expect, it } from 'vitest';
import { authCookieName, holdsAuthCookie } from './auth-cookie';

const NAME = 'sb-djmwvghsedgdlavcpvhc-auth-token';

describe('the session’s cookies', () => {
	it('go by Supabase’s own name for the project, hosted or local', () => {
		expect(authCookieName('https://djmwvghsedgdlavcpvhc.supabase.co')).toBe(NAME);
		expect(authCookieName('http://127.0.0.1:54321')).toBe('sb-127-auth-token');
	});

	it('are held while there is a session, whole or in parts, or a sign-in under way', () => {
		expect(holdsAuthCookie(`${NAME}=base64-eyJ`, NAME)).toBe(true);
		expect(holdsAuthCookie(`theme=dark; ${NAME}.0=base64-eyJ; ${NAME}.1=fQ`, NAME)).toBe(true);
		expect(holdsAuthCookie(`${NAME}-code-verifier=abc`, NAME)).toBe(true);
	});

	it('are not held where the browser has none of them', () => {
		expect(holdsAuthCookie('', NAME)).toBe(false);
		expect(holdsAuthCookie('theme=dark; sb-other-auth-token=x', NAME)).toBe(false);
	});
});
