// The sitemap and the robots file (PLAN D94). The sitemap names what a search engine may list:
// the site's public pages and the page of each world listed in the gallery, with when it last
// changed. The robots file lets every page be fetched, since a page kept out of search says so
// itself in its answer, and names the sitemap at the site's own address alone.
import type { SupabaseClient } from '@supabase/supabase-js';
import { PUBLIC_PAGES } from '../components/site/site';
import { check } from '../worlds/cloud';
import { escapeHtml } from './head';
import { onSite } from './indexing';

export const SITEMAP_PATH = '/sitemap.xml';
/** The most addresses one sitemap file holds (sitemaps.org). */
export const SITEMAP_MAX_ADDRESSES = 50_000;
/** Worlds asked of Postgres at a time: as many as it gives at once (`private.sitemap_page_max()`). */
const WORLDS_AT_A_TIME = 1000;

export interface SitemapWorld {
	id: string;
	changedAtMs: number;
}

interface WorldRow {
	id: string;
	changed_at: string;
}

/** The listed worlds, the latest listed first, up to what one sitemap holds beside the site's pages. */
export async function sitemapWorlds(
	supabase: SupabaseClient,
	most = SITEMAP_MAX_ADDRESSES - PUBLIC_PAGES.length,
): Promise<SitemapWorld[]> {
	const worlds: SitemapWorld[] = [];
	while (worlds.length < most) {
		const rows =
			check<WorldRow[] | null>(
				await supabase.rpc('sitemap_worlds', {
					p_limit: WORLDS_AT_A_TIME,
					p_offset: worlds.length,
				}),
			) ?? [];
		worlds.push(...rows.map((row) => ({ id: row.id, changedAtMs: Date.parse(row.changed_at) })));
		if (rows.length < WORLDS_AT_A_TIME) break;
	}
	return worlds.slice(0, most);
}

/** The sitemap of a site at `origin`: its public pages, then its listed worlds' pages. */
export function sitemapXml(origin: string, worlds: readonly SitemapWorld[]): string {
	const pages = PUBLIC_PAGES.map(
		(path) => `<url><loc>${escapeHtml(`${origin}${path}`)}</loc></url>`,
	);
	const listed = worlds.map(
		(world) =>
			`<url><loc>${escapeHtml(`${origin}/w/${world.id}`)}</loc><lastmod>${new Date(world.changedAtMs).toISOString()}</lastmod></url>`,
	);
	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		...pages,
		...listed,
		'</urlset>',
		'',
	].join('\n');
}

/** The robots file for the address it is asked at: the sitemap is named where pages are listed, at the site's own. */
export function robotsTxt(url: URL): string {
	const lines = ['User-agent: *', 'Allow: /'];
	if (onSite(url)) lines.push('', `Sitemap: ${url.origin}${SITEMAP_PATH}`);
	return `${lines.join('\n')}\n`;
}
