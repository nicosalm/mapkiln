// What a search engine and a chat that unfurls a link are given (PLAN D94): the robots file, the
// sitemap, a head written before any script runs, and on every answer at an address that is not
// the site's own, the word that it is not to be listed. The last test is M6b's exit check, a
// listed world in the sitemap and one open to its link alone not, against the local Supabase:
// `ACCOUNTS=1 pnpm --filter web test:e2e search`.
import { SITE } from '@map/shared';
import { expect, test } from '@playwright/test';
import { addWorld, freshEmail, makeAccount, shareWorld } from '../lib/testing/accounts';

const NOT_LISTED = 'noindex';
const A_WORLD = '00000000-0000-4000-8000-000000000001';
const titleOf = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1];
const canonicalOf = (html: string) => /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1];
const describedAs = (html: string) => /<meta name="description" content="([^"]*)"/.exec(html)?.[1];

test('the robots file lets every page be fetched, and names no sitemap where nothing is listed', async ({
	request,
}) => {
	const robots = await request.get('/robots.txt');
	expect(robots.headers()['content-type']).toContain('text/plain');
	expect(await robots.text()).toBe('User-agent: *\nAllow: /\n');
});

test('the sitemap names the site’s public pages by this address', async ({ request, baseURL }) => {
	const sitemap = await request.get('/sitemap.xml');
	expect(sitemap.headers()['content-type']).toContain('application/xml');
	const xml = await sitemap.text();
	for (const page of ['/', '/gallery', '/pricing', '/about']) {
		expect(xml).toContain(`<loc>${baseURL}${page}</loc>`);
	}
	expect(xml).not.toContain('/worlds<');
});

test('every answer at an address that is not the site’s says it is not to be listed', async ({
	request,
}) => {
	for (const path of [
		'/',
		'/gallery',
		'/worlds',
		`/w/${A_WORLD}`,
		'/api/founder/offer',
		'/sitemap.xml',
		'/no-such-page',
	]) {
		const answer = await request.get(path);
		expect(answer.headers()['x-robots-tag'], path).toBe(NOT_LISTED);
	}
});

test('a page’s head names the site before any script runs, and a world that is not listed is given no more', async ({
	request,
}) => {
	for (const path of ['/pricing', `/w/${A_WORLD}`]) {
		const html = await (await request.get(path)).text();
		expect(titleOf(html), path).toBe(SITE.name);
		expect(describedAs(html), path).toBe(SITE.tagline);
		expect(canonicalOf(html), path).toBeUndefined();
		expect(html, path).toContain(`<meta property="og:title" content="${SITE.name}"`);
	}
});

test('a page drawn in the browser keeps the one description the server wrote', async ({ page }) => {
	await page.goto('/gallery');
	await expect(page).toHaveTitle(`Gallery · ${SITE.name}`);
	await expect(page.locator('meta[name="description"]')).toHaveCount(1);
});

test.describe('with accounts', () => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');

	test('a listed world’s page is named for the world and is in the sitemap; open to its link alone it is neither', async ({
		request,
		page,
		baseURL,
	}) => {
		const email = freshEmail('listed');
		await makeAccount(email);
		const name = `Holt ${crypto.randomUUID().slice(0, 8)}`;
		const id = await addWorld(email, name);
		await shareWorld(id, 'listed', 'Islands in a "cold" sea.');
		const address = `${baseURL}/w/${id}`;

		const listed = await request.get(`/w/${id}`);
		const html = await listed.text();
		expect(titleOf(html)).toBe(`${name} · ${SITE.name}`);
		expect(describedAs(html)).toBe('Islands in a &quot;cold&quot; sea.');
		expect(canonicalOf(html)).toBe(address);
		expect(html).toContain(`<meta property="og:title" content="${name}"`);
		expect(html.match(/name="description"/g)).toHaveLength(1);
		expect(listed.headers()['x-robots-tag']).toBe(NOT_LISTED);
		expect(await (await request.get('/sitemap.xml')).text()).toContain(`<loc>${address}</loc>`);

		// In the browser the name stands while the world opens, and what was said of this page goes with it.
		await page.goto(`/w/${id}`);
		await expect(page).toHaveTitle(`${name} · ${SITE.name}`);
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', address);
		await expect(page.locator('meta[name="description"]')).toHaveCount(1);
		await page.getByRole('banner').getByRole('link').first().click();
		await expect(page).not.toHaveURL(/\/w\//);
		await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);

		await shareWorld(id, 'link');
		const linked = await (await request.get(`/w/${id}`)).text();
		expect(titleOf(linked)).toBe(SITE.name);
		expect(canonicalOf(linked)).toBeUndefined();
		expect(linked).not.toContain(name);
		expect(await (await request.get('/sitemap.xml')).text()).not.toContain(id);
	});
});
