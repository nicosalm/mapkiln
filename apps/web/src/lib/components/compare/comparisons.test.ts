import { SITE } from '@map/shared';
import { describe, expect, it } from 'vitest';
import { TIER_ENTITLEMENTS } from '../../account/limits';
import { SUPPORTER_PRICE } from '../../billing/prices';
import { PUBLIC_PAGE_WORDS, PUBLIC_PAGES, pageTitle, SITE_LINK_GROUPS } from '../site/site';
import { COMPARED } from './compared';
import { COMPARISONS, MAPKILN_ROWS, type RowId } from './comparisons';

/** What every comparison speaks to, whatever else the other tool's pages leave unsaid. */
const CORE: readonly RowId[] = [
	'made',
	'rivers',
	'names',
	'runsOn',
	'export',
	'price',
	'commercial',
];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A summary is shown whole where a search result or a pasted link previews the page. */
const SUMMARY_MAX_LENGTH = 200;

describe('the comparisons', () => {
	it('are one page for each tool compared, each public and listed in the footer under Compare', () => {
		expect(COMPARISONS.map((comparison) => comparison.product)).toEqual([...COMPARED]);
		const compare = SITE_LINK_GROUPS.find((group) => group.label === 'Compare');
		expect(compare?.links.map((link) => link.href)).toEqual(
			COMPARED.map((product) => product.path),
		);
		for (const product of COMPARED) expect(PUBLIC_PAGES).toContain(product.path);
	});

	it('are titled by the two names alone, the site’s name not repeated after them', () => {
		for (const product of COMPARED) {
			expect(PUBLIC_PAGE_WORDS[product.path].name).toBe(`${SITE.name} vs ${product.name}`);
			expect(pageTitle(product.path)).toBe(`${SITE.name} vs ${product.name}`);
			expect(product.summary.length).toBeLessThanOrEqual(SUMMARY_MAX_LENGTH);
		}
		expect(pageTitle('/pricing')).toBe(`Pricing · ${SITE.name}`);
	});

	it('each speak to how a map is made, export, price and commercial use, and say when they were checked', () => {
		for (const comparison of COMPARISONS) {
			for (const row of CORE)
				expect(comparison.rows[row], `${comparison.product.path} ${row}`).toBeTruthy();
			expect(comparison.checkedOn).toMatch(ISO_DAY);
			expect(Number.isNaN(Date.parse(comparison.checkedOn))).toBe(false);
			expect(comparison.chooseThem.length).toBeGreaterThan(0);
			expect(comparison.chooseMapKiln.length).toBeGreaterThan(0);
		}
	});

	it('cite the other tool’s own pages for what they say of it', () => {
		for (const comparison of COMPARISONS) {
			expect(comparison.sources[0]?.url).toBe(comparison.site);
			for (const source of [comparison.site, ...comparison.sources.map((each) => each.url)]) {
				expect(new URL(source).protocol).toBe('https:');
			}
		}
	});

	it('give MapKiln’s side from the tiers and prices the app holds', () => {
		const { free, supporter } = TIER_ENTITLEMENTS;
		expect(MAPKILN_ROWS.together).toContain(`${free.maxEditors} editors`);
		expect(MAPKILN_ROWS.together).toContain(`${supporter.maxEditors} with Supporter`);
		expect(MAPKILN_ROWS.kept).toContain(`${free.maxWorlds} cloud worlds`);
		expect(MAPKILN_ROWS.export).toContain('PNG up to 4K');
		expect(MAPKILN_ROWS.export).toContain('PNG up to 8K and SVG');
		expect(MAPKILN_ROWS.price).toContain(SUPPORTER_PRICE.month);
		expect(MAPKILN_ROWS.price).toContain(SUPPORTER_PRICE.year);
		expect(MAPKILN_ROWS.styles).toBe('Atlas, Ink, Parchment and Canvas, switchable at any time.');
	});
});
