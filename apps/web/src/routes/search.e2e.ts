// What a search engine and a chat that unfurls a link are given (PLAN D116): the robots file, the
// sitemap, a head written before any script runs, and on every answer at an address that is not
// the site's own, the word that it is not to be listed. The last test is M6b's exit check, a
// listed world in the sitemap and one open to its link alone not, against the local Supabase:
// `ACCOUNTS=1 pnpm --filter web test:e2e search`.
import { SITE } from '@map/shared';
import { expect, test } from '@playwright/test';
import { PUBLIC_PAGE_WORDS, pageTitle } from '../lib/components/site/site';
import { addWorld, freshEmail, makeAccount, shareWorld } from '../lib/testing/accounts';

const NOT_LISTED = 'noindex';
const A_WORLD = '00000000-0000-4000-8000-000000000001';
const titleOf = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1];
const canonicalOf = (html: string) => /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1];
const describedAs = (html: string) => /<meta name="description" content="([^"]*)"/.exec(html)?.[1];
const pictureOf = (html: string) => /<meta property="og:image" content="([^"]*)"/.exec(html)?.[1];
const HTTP_OK = 200;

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

test('a public page’s head names the page before any script runs, and a world that is not public is given the site’s', async ({
	request,
}) => {
	const pricing = await (await request.get('/pricing')).text();
	expect(titleOf(pricing)).toBe(pageTitle('/pricing'));
	expect(describedAs(pricing)).toBe(PUBLIC_PAGE_WORDS['/pricing'].summary);
	expect(pricing).toContain('<meta property="og:title" content="Pricing"');
	expect(canonicalOf(pricing)).toBeUndefined();
	// The picture a pasted link to the site shows is one the built app serves.
	const picture = await request.get(pictureOf(pricing) ?? '');
	expect(picture.status()).toBe(HTTP_OK);
	expect(picture.headers()['content-type']).toBe('image/jpeg');

	const world = await (await request.get(`/w/${A_WORLD}`)).text();
	expect(titleOf(world)).toBe(SITE.name);
	expect(describedAs(world)).toBe(SITE.tagline);
	expect(canonicalOf(world)).toBeUndefined();
	expect(world).toContain(`<meta property="og:title" content="${SITE.name}"`);
});

test('a page drawn in the browser keeps the one description the server wrote, until the page changes', async ({
	page,
}) => {
	await page.goto('/gallery');
	await expect(page).toHaveTitle(pageTitle('/gallery'));
	await expect(page.locator('meta[name="description"]')).toHaveAttribute(
		'content',
		PUBLIC_PAGE_WORDS['/gallery'].summary,
	);
	// What was said of the gallery's page goes with it: the next page is not summed up as the gallery.
	await page.getByRole('banner').getByRole('link', { name: 'Pricing' }).click();
	await expect(page).toHaveTitle(pageTitle('/pricing'));
	await expect(page.locator('meta[name="description"]')).toHaveCount(0);
});

test.describe('with accounts', () => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');

	test('a listed world’s page is named for the world and is in the sitemap; open to its link alone it is named and in no sitemap', async ({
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

		// Open to its link alone it is named to whoever has its address, without its description or an address of its own.
		await shareWorld(id, 'link');
		const linked = await (await request.get(`/w/${id}`)).text();
		expect(titleOf(linked)).toBe(`${name} · ${SITE.name}`);
		expect(describedAs(linked)).toBe(`A world made in ${SITE.name}.`);
		expect(canonicalOf(linked)).toBeUndefined();
		expect(linked).not.toContain('og:url');
		expect(await (await request.get('/sitemap.xml')).text()).not.toContain(id);

		await shareWorld(id, 'private');
		const hidden = await (await request.get(`/w/${id}`)).text();
		expect(titleOf(hidden)).toBe(SITE.name);
		expect(hidden).not.toContain(name);
	});
});
