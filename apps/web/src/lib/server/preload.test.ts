import { describe, expect, it } from 'vitest';
import { preloadedFor } from './preload';

const FACE = (name: string) =>
	({ type: 'font', path: `/_app/immutable/assets/${name}.Bx1.woff2` }) as const;

describe('what a page asks for with its first answer', () => {
	it('is its scripts and styles on every page', () => {
		for (const route of ['/(site)/pricing', '/(app)/worlds', '/w/[id]', null]) {
			const preloaded = preloadedFor(route);
			expect(preloaded({ type: 'js', path: '/_app/immutable/entry/start.js' })).toBe(true);
			expect(preloaded({ type: 'css', path: '/_app/immutable/assets/0.css' })).toBe(true);
			expect(preloaded({ type: 'asset', path: '/_app/immutable/assets/hero.webp' })).toBe(false);
		}
	});

	it('is, on a page of the site, the two faces its first paint is set in, and on no other page', () => {
		const site = preloadedFor('/(site)/pricing');
		expect(site(FACE('KilnSans-Regular'))).toBe(true);
		expect(site(FACE('KilnSans-SemiBold'))).toBe(true);
		expect(site(FACE('KilnSans-Italic'))).toBe(false);
		expect(site(FACE('KilnSans-Medium'))).toBe(false);
		for (const route of ['/(app)/worlds', '/w/[id]', null]) {
			expect(preloadedFor(route)(FACE('KilnSans-Regular'))).toBe(false);
		}
	});
});
