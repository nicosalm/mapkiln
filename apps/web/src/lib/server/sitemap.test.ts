import { SITE } from '@map/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { PUBLIC_PAGES } from '../components/site/site';
import { robotsTxt, sitemapWorlds, sitemapXml } from './sitemap';

const ORIGIN = 'https://mapkiln.test';
const worldId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Postgres holding `count` listed worlds, giving at most a thousand at a time, as it does. */
function database(count: number) {
	const rpc = vi.fn(
		async (_name: string, { p_limit, p_offset }: { p_limit: number; p_offset: number }) => ({
			data: Array.from(
				{ length: Math.max(0, Math.min(p_limit, 1000, count - p_offset)) },
				(_, i) => ({
					id: worldId(p_offset + i),
					changed_at: '2026-06-01T12:00:00Z',
				}),
			),
			error: null,
		}),
	);
	return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe('the sitemap', () => {
	it('names the site’s public pages, then each listed world’s page with when it last changed', () => {
		const xml = sitemapXml(ORIGIN, [
			{ id: worldId(1), changedAtMs: Date.parse('2026-06-01T12:00:00Z') },
		]);
		expect(
			xml.startsWith(
				'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
			),
		).toBe(true);
		const addresses = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);
		expect(addresses).toEqual([
			...PUBLIC_PAGES.map((page) => `${ORIGIN}${page}`),
			`${ORIGIN}/w/${worldId(1)}`,
		]);
		expect(xml).toContain(
			`<loc>${ORIGIN}/w/${worldId(1)}</loc><lastmod>2026-06-01T12:00:00.000Z</lastmod>`,
		);
	});

	it('reads every listed world, a thousand at a time, and stops at what one sitemap holds', async () => {
		const all = database(2300);
		const worlds = await sitemapWorlds(all.client);
		expect(worlds).toHaveLength(2300);
		expect(new Set(worlds.map((world) => world.id)).size).toBe(2300);
		expect(all.rpc.mock.calls.map(([, asked]) => asked.p_offset)).toEqual([0, 1000, 2000]);

		const capped = database(5000);
		expect(await sitemapWorlds(capped.client, 1500)).toHaveLength(1500);
		expect(capped.rpc).toHaveBeenCalledTimes(2);
	});

	it('fails where the worlds cannot be read, so none is taken for all', async () => {
		const client = {
			rpc: async () => ({ data: null, error: { message: 'down' } }),
		} as unknown as SupabaseClient;
		await expect(sitemapWorlds(client)).rejects.toThrow('down');
	});
});

describe('the robots file', () => {
	it('lets every page be fetched and names the sitemap at the site’s own address', () => {
		expect(robotsTxt(new URL('/robots.txt', SITE.url))).toBe(
			`User-agent: *\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`,
		);
	});

	it('names no sitemap at any other address, where nothing is listed', () => {
		expect(robotsTxt(new URL('https://preview.example.workers.dev/robots.txt'))).toBe(
			'User-agent: *\nAllow: /\n',
		);
	});
});
