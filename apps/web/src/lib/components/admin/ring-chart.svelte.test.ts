// The app's own styles: axe judges contrast as the ring is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import RingChart from './ring-chart.svelte';

const PARTS = [
	{ label: 'Active this week', count: 547 },
	{ label: 'Active earlier this month', count: 577 },
	{ label: 'Inactive for a month or more', count: 0 },
	{ label: 'Never active', count: 418 },
];
const props = {
	title: 'Accounts by last activity',
	parts: PARTS,
	units: ['account', 'accounts'] as const,
};

describe('a ring chart', () => {
	it('names each part with its count and share, the whole in the middle, and draws an arc for each part with any', async () => {
		await render(RingChart, { target: frame(640), props });
		await expect.element(page.getByText('1,542')).toBeVisible();
		await expect.element(page.getByText('547 (35%)')).toBeVisible();
		await expect.element(page.getByText('0 (0%)')).toBeVisible();
		expect(document.querySelectorAll('figure svg path')).toHaveLength(3);
	});

	it('draws a part that is the whole as a full ring', async () => {
		await render(RingChart, {
			target: frame(640),
			props: {
				...props,
				parts: [
					{ label: 'Returned', count: 4 },
					{ label: 'Did not return', count: 0 },
				],
			},
		});
		expect(document.querySelectorAll('figure svg path')).toHaveLength(0);
		expect(document.querySelectorAll('figure svg circle')).toHaveLength(2);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(RingChart, { target: frame(640), props });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
