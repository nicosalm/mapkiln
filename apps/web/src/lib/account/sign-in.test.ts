import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	AFTER_SIGN_IN_PATH,
	afterSignIn,
	barSignInHref,
	providerReturnUrl,
	SIGN_IN_PATH,
	signInHref,
} from './sign-in';

const SITE = 'https://mapkiln.test';

describe('signing in returns to where it started', () => {
	it('round-trips a path and its query', () => {
		const from = new URL(`${SITE}/w/abc?view=2`);
		const back = new URL(signInHref(from), SITE);
		expect(back.pathname).toBe(SIGN_IN_PATH);
		expect(afterSignIn(back)).toBe('/w/abc?view=2');
	});

	it('does not return to the sign-in page itself', () => {
		expect(signInHref(new URL(`${SITE}${SIGN_IN_PATH}?next=/x`))).toBe(SIGN_IN_PATH);
	});

	it('goes to the worlds page when nothing was asked for', () => {
		expect(afterSignIn(new URL(`${SITE}${SIGN_IN_PATH}`))).toBe(AFTER_SIGN_IN_PATH);
	});

	it('never sends anyone off the site, whatever the link says', () => {
		const tricks = fc.constantFrom(
			'https://evil.example',
			'//evil.example',
			'/\\evil.example',
			'\\\\evil.example',
			'javascript:alert(1)',
			' /x',
		);
		fc.assert(
			fc.property(fc.oneof(tricks, fc.string(), fc.webUrl()), (next) => {
				const url = new URL(`${SITE}${SIGN_IN_PATH}`);
				url.searchParams.set('next', next);
				const target = new URL(afterSignIn(url), SITE);
				expect(target.origin).toBe(SITE);
			}),
		);
	});
});

describe('a bar’s Sign in', () => {
	it.each(['/', '/about', '/pricing'])(
		'leads to the person’s worlds from %s, which shows the same to everyone',
		(path) => {
			const back = new URL(barSignInHref(new URL(`${SITE}${path}`)), SITE);
			expect(afterSignIn(back)).toBe(AFTER_SIGN_IN_PATH);
		},
	);

	it.each(['/gallery?order=new', '/w/abc', '/worlds', '/redeem/ABCD-EFGH-JKLM'])(
		'returns to %s, which has something of the person’s or for them to do',
		(path) => {
			const back = new URL(barSignInHref(new URL(`${SITE}${path}`)), SITE);
			expect(afterSignIn(back)).toBe(path);
		},
	);
});

describe('a provider’s way back', () => {
	it('keeps where to go next and drops what an earlier try left in the address', () => {
		const url = new URL(
			`${SITE}${SIGN_IN_PATH}?code=c1&error=server_error&error_description=Multiple+accounts&next=%2Fw%2Fabc#error=x`,
		);
		expect(providerReturnUrl(url)).toBe(`${SITE}${SIGN_IN_PATH}?next=%2Fw%2Fabc`);
	});

	it('is the bare sign-in page when nothing was asked for', () => {
		expect(providerReturnUrl(new URL(`${SITE}${SIGN_IN_PATH}?error=x`))).toBe(
			`${SITE}${SIGN_IN_PATH}`,
		);
	});
});
