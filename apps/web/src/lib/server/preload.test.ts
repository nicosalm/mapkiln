import { describe, expect, it } from 'vitest';
import { preloaded } from './preload';

const FACE = (name: string) =>
	({ type: 'font', path: `/_app/immutable/assets/${name}.Bx1.woff2` }) as const;

describe('what a page asks for with its first answer', () => {
	it('is its scripts and styles, and no picture', () => {
		expect(preloaded({ type: 'js', path: '/_app/immutable/entry/start.js' })).toBe(true);
		expect(preloaded({ type: 'css', path: '/_app/immutable/assets/0.css' })).toBe(true);
		expect(preloaded({ type: 'asset', path: '/_app/immutable/assets/hero.webp' })).toBe(false);
	});

	// The interface is set in Kiln Sans too, so the bar's links and a page's buttons, in its medium, are in every first paint.
	it('is the three faces a first paint is set in, and not the italic', () => {
		expect(preloaded(FACE('KilnSans-Regular'))).toBe(true);
		expect(preloaded(FACE('KilnSans-Medium'))).toBe(true);
		expect(preloaded(FACE('KilnSans-SemiBold'))).toBe(true);
		expect(preloaded(FACE('KilnSans-Italic'))).toBe(false);
	});
});
