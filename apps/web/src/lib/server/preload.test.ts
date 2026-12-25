import { describe, expect, it } from 'vitest';
import { DRAWN_FROM_DATA, preloaded, preloadTags } from './preload';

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

describe('the data a page asks for along with itself', () => {
	const at = (path: string) => new URL(path, 'https://mapkiln.com');

	it('is asked for at the address the page is opened at, its query kept and escaped', () => {
		expect(preloadTags('/(site)/gallery', at('/gallery?order=score&page=2'))).toEqual([
			'<link rel="preload" as="fetch" crossorigin href="/gallery/__data.json?order=score&amp;page=2&amp;x-sveltekit-invalidated=001">',
		]);
		expect(preloadTags('/(site)/gallery', at('/gallery?order="><script>')).join()).not.toContain(
			'<script',
		);
	});

	it('is nothing for a page that is not drawn from any, or an address that is no page', () => {
		expect(preloadTags('/(site)/pricing', at('/pricing'))).toEqual([]);
		expect(preloadTags(null, at('/nowhere'))).toEqual([]);
	});

	it('is asked for by every page of the site that reads any on the server', () => {
		const routes = Object.keys(import.meta.glob('/src/routes/**/+page.server.ts'))
			.map((file) => file.replace('/src/routes', '').replace('/+page.server.ts', ''))
			.filter((route) => route.startsWith('/(site)'));
		expect(routes.sort()).toEqual([...DRAWN_FROM_DATA].sort());
	});
});

describe('the picture the landing page asks for along with itself', () => {
	it('is one for each theme and screen, and never two for the same', () => {
		const tags = preloadTags('/(site)', new URL('https://mapkiln.com/'));
		const medias = tags.map((tag) => /media="([^"]+)"/.exec(tag)?.[1]);
		expect(tags.every((tag) => /rel="preload" as="image" href="[^"]+"/.test(tag))).toBe(true);
		expect(new Set(medias).size).toBe(tags.length);
		for (const scheme of ['light', 'dark'])
			expect(
				medias.filter((media) => media?.includes(`(prefers-color-scheme: ${scheme})`)),
			).toHaveLength(3);
	});
});

describe('the connection a world’s page makes ahead', () => {
	it('is made for a world that may be in the cloud, and for no other', () => {
		const url = new URL('https://mapkiln.com/w/one');
		const ahead = preloadTags('/w/[id]', url, { fromCloud: true });
		expect(
			ahead.every((tag) => /^<link rel="preconnect" crossorigin href="https?:[^"]+">$/.test(tag)),
		).toBe(true);
		expect(preloadTags('/w/[id]', url)).toEqual([]);
	});
});
