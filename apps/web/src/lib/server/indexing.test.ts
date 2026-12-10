import { SITE } from '@map/shared';
import { describe, expect, it } from 'vitest';
import { PUBLIC_PAGES } from '../components/site/site';
import { mayBeListed, onSite, worldPageOf } from './indexing';

const WORLD = '7814eae4-c298-4bfd-8c27-d7aa6067d2c6';
const at = (path: string, origin: string = SITE.url) => new URL(path, origin);

/** The site's own pages that are kept out of search on purpose: they lead somewhere of one's own. */
const KEPT_OUT = ['/join', '/sign-in'];

const SITE_ROUTES = '../../routes/(site)';
/** Every page of the site that has one address, read from its routes. */
const sitePages = Object.keys(import.meta.glob('../../routes/**/+page.svelte'))
	.filter((file) => file.startsWith(`${SITE_ROUTES}/`))
	.map((file) => file.slice(SITE_ROUTES.length).replace(/\/?\+page\.svelte$/, '') || '/')
	.filter((path) => !path.includes('['));

describe('what a search engine may list', () => {
	it('is the site’s public pages and a listed world’s page, at the site’s own address', () => {
		for (const page of PUBLIC_PAGES) expect(mayBeListed(at(page)), page).toBe(true);
		expect(mayBeListed(at('/gallery?order=new&page=2'))).toBe(true);
		expect(mayBeListed(at('/pricing/'))).toBe(true);
		expect(mayBeListed(at(`/w/${WORLD}`), { listed: true })).toBe(true);
	});

	it('is no world open to its link alone, though its page’s head names it', () => {
		expect(mayBeListed(at(`/w/${WORLD}`), { listed: false })).toBe(false);
	});

	it('is no world that is not public, no page of one’s own and no route', () => {
		for (const path of [
			`/w/${WORLD}`,
			'/worlds',
			'/account',
			'/admin',
			'/sign-in',
			'/join',
			'/redeem/BETA-AAAA-BBBB-CCCC',
			`/render/card/${WORLD}`,
			`/api/worlds/${WORLD}/card/light`,
			'/sitemap.xml',
			'/robots.txt',
			'/no-such-page',
		]) {
			expect(mayBeListed(at(path)), path).toBe(false);
		}
	});

	it('is nothing at any other address, a preview deployment’s or this computer’s', () => {
		for (const origin of [
			'https://mapkiln-web.example.workers.dev',
			'https://www.mapkiln.com',
			'http://mapkiln.com',
			'http://localhost:4173',
		]) {
			expect(onSite(at('/', origin)), origin).toBe(false);
			expect(mayBeListed(at('/', origin)), origin).toBe(false);
			expect(mayBeListed(at(`/w/${WORLD}`, origin), { listed: true }), origin).toBe(false);
		}
	});

	it('takes a world’s page for one only at the world’s own address', () => {
		expect(worldPageOf(`/w/${WORLD}`)).toBe(WORLD);
		expect(worldPageOf(`/w/${WORLD.toUpperCase()}/`)).toBe(WORLD);
		for (const path of [
			`/w/${WORLD}/__data.json`,
			'/w/not-a-world',
			`/w/${WORLD}x`,
			`/api/worlds/${WORLD}`,
			'/w',
		]) {
			expect(worldPageOf(path), path).toBeUndefined();
		}
	});

	it('has every page of the site either listed or kept out on purpose', () => {
		expect(sitePages.length).toBeGreaterThan(0);
		expect([...sitePages].sort()).toEqual([...PUBLIC_PAGES, ...KEPT_OUT].sort());
	});
});
