// A comparison page with the app's own styles, as axe judges it (PLAN D132).
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import ComparePage from './compare-page.svelte';
import { AZGAAR, INKARNATE, MAPKILN_ROWS, ROWS } from './comparisons';

const WIDE = { widthPx: 1280, heightPx: 800 };
/** As narrow as a phone, where a row's name stands over its two cells. */
const PHONE = { widthPx: 360, heightPx: 800 };

const table = () => page.getByRole('table', { name: 'Features' });

describe('a comparison page', () => {
	it('heads itself with the two names and the day it was checked', async () => {
		await render(ComparePage, { target: frame(), props: { comparison: INKARNATE } });
		await expect
			.element(page.getByRole('heading', { level: 1, name: 'MapKiln vs Inkarnate' }))
			.toBeVisible();
		await expect.element(page.getByText('Last checked December 19, 2026.')).toBeVisible();
	});

	it('sets the two side by side in a table, a row for each thing the other tool’s pages speak to', async () => {
		await page.viewport(WIDE.widthPx, WIDE.heightPx);
		await render(ComparePage, { target: frame(), props: { comparison: AZGAAR } });
		expect(
			table()
				.getByRole('columnheader')
				.elements()
				.map((header) => header.textContent?.trim()),
		).toEqual(['Feature', 'MapKiln', 'Azgaar']);
		const shown = ROWS.filter((row) => AZGAAR.rows[row.id] !== undefined);
		expect(
			table()
				.getByRole('rowheader')
				.elements()
				.map((header) => header.textContent?.trim()),
		).toEqual(shown.map((row) => row.label));
		expect(shown.map((row) => row.id)).not.toContain('art');
		const export_ = table().getByRole('row', { name: /^Export/ });
		await expect.element(export_.getByRole('cell').first()).toHaveTextContent(MAPKILN_ROWS.export);
		await expect
			.element(export_.getByRole('cell').last())
			.toHaveTextContent(AZGAAR.rows.export ?? '');
	});

	it('stands each row’s name over its two cells on a phone', async () => {
		await page.viewport(PHONE.widthPx, PHONE.heightPx);
		await render(ComparePage, { target: frame(), props: { comparison: INKARNATE } });
		const row = table().getByRole('row', { name: /^Pricing/ });
		const name = row.getByRole('rowheader').element().getBoundingClientRect();
		const [ours, theirs] = row
			.getByRole('cell')
			.elements()
			.map((cell) => cell.getBoundingClientRect());
		if (!ours || !theirs) throw new Error('a row with no cells');
		expect(ours.top).toBeGreaterThanOrEqual(name.bottom);
		expect(theirs.top).toBe(ours.top);
		expect(theirs.left).toBeGreaterThan(ours.right);
	});

	it('cites its sources, each opening in a new tab, and leads to the other comparisons', async () => {
		await render(ComparePage, { target: frame(), props: { comparison: INKARNATE } });
		const sources = page.getByRole('region', { name: 'Sources' });
		for (const source of INKARNATE.sources) {
			const link = sources.getByRole('link', {
				name: `${source.label} (opens in a new tab)`,
				exact: true,
			});
			await expect.element(link).toHaveAttribute('href', source.url);
			await expect.element(link).toHaveAttribute('target', '_blank');
			await expect.element(link).toHaveAttribute('rel', 'noopener noreferrer');
		}
		const others = page.getByRole('navigation', { name: 'Other comparisons' });
		expect(
			others
				.getByRole('link')
				.elements()
				.map((link) => link.getAttribute('href')),
		).toEqual(['/compare/wonderdraft', '/compare/azgaar']);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		await page.viewport(WIDE.widthPx, WIDE.heightPx);
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(ComparePage, { target: frame(), props: { comparison: INKARNATE } });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
