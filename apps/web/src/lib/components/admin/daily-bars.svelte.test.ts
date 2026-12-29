// The app's own styles: axe judges contrast as the chart is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import DailyBars from './daily-bars.svelte';

const DAYS = [
	{ day: '2026-12-01', count: 3 },
	{ day: '2026-12-02', count: 0 },
	{ day: '2026-12-03', count: 1 },
];
const props = {
	title: 'Sign-ups a day',
	legend: 'Sign-ups per day',
	totalWords: 'sign-ups in the last 30 days',
	days: DAYS,
	units: ['account', 'accounts'] as const,
};
const tooltip = () => document.querySelector('figure p.bg-foreground')?.textContent?.trim() ?? '';

describe('a count a day', () => {
	it('names each day by its count and its change from the previous day, a column for each day with any', async () => {
		await render(DailyBars, { target: frame(640), props });
		const days = page.getByRole('group', { name: 'Sign-ups a day' }).getByRole('button');
		await expect.poll(() => days.elements().length).toBe(DAYS.length);
		await expect.element(days.nth(0)).toHaveAccessibleName('3 accounts, Dec 1');
		await expect
			.element(days.nth(1))
			.toHaveAccessibleName('0 accounts, Dec 2, −3 from the previous day');
		await expect
			.element(days.nth(2))
			.toHaveAccessibleName('1 account, Dec 3, +1 from the previous day');
		expect(document.querySelectorAll('figure svg path')).toHaveLength(2);
	});

	it('stands each column at its count exactly, on the baseline', async () => {
		await render(DailyBars, { target: frame(640), props });
		const box = (index: number) =>
			document.querySelectorAll<SVGPathElement>('figure svg path')[index]?.getBBox();
		await expect.poll(() => box(0)?.width).toBeGreaterThan(1);
		// The top gridline marks 5: three of five, and one.
		expect(box(0)?.height).toBeCloseTo((160 * 3) / 5, 1);
		expect(box(1)?.height).toBeCloseTo(160 / 5, 1);
		for (const at of [0, 1]) expect((box(at)?.y ?? 0) + (box(at)?.height ?? 0)).toBeCloseTo(160, 1);
	});

	it('goes from day to day by the arrow keys, from one stop at the latest', async () => {
		await render(DailyBars, { target: frame(640), props });
		const days = page.getByRole('group', { name: 'Sign-ups a day' }).getByRole('button');
		await expect.poll(() => days.elements().map((day) => day.tabIndex)).toEqual([-1, -1, 0]);
		(days.nth(2).element() as HTMLElement).focus();
		await expect.poll(tooltip).toContain('1 account Dec 3');
		await expect.poll(tooltip).toContain('+1 from the previous day');
		await userEvent.keyboard('{ArrowLeft}');
		await expect.element(days.nth(1)).toHaveFocus();
		await expect.poll(tooltip).toContain('0 accounts Dec 2');
		await userEvent.keyboard('{Home}');
		await expect.element(days.nth(0)).toHaveFocus();
		await userEvent.keyboard('{End}');
		await expect.element(days.nth(2)).toHaveFocus();
	});

	// Regression: a day's column showed the hand of something pressed, and pressing it does nothing.
	it('shows no hand over a day, which is read and not pressed', async () => {
		await render(DailyBars, { target: frame(640), props });
		const [day] = document.querySelectorAll<HTMLElement>('figure button');
		expect(day && getComputedStyle(day).cursor).toBe('default');
	});

	it('opens a day with any by a press or by Enter, and none without', async () => {
		const onopen = vi.fn();
		await render(DailyBars, { target: frame(640), props: { ...props, onopen } });
		const days = page.getByRole('group', { name: 'Sign-ups a day' }).getByRole('button');
		await days.nth(0).click();
		expect(onopen).toHaveBeenLastCalledWith(0, false);
		(days.nth(2).element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		expect(onopen).toHaveBeenLastCalledWith(2, true);
		await days.nth(1).click();
		expect(onopen).toHaveBeenCalledTimes(2);
		expect(getComputedStyle(days.nth(1).element()).cursor).toBe('default');
		expect(getComputedStyle(days.nth(0).element()).cursor).toBe('pointer');
	});

	it('shows a day’s count beside the pointer', async () => {
		await render(DailyBars, { target: frame(640), props });
		await page.getByRole('button', { name: '3 accounts, Dec 1' }).hover();
		await expect.poll(tooltip).toBe('3 accounts Dec 1');
	});

	it('says how the last week compares with the one before, and draws the average over each week', async () => {
		const fortnight = Array.from({ length: 14 }, (_, at) => ({
			day: `2026-12-${String(at + 1).padStart(2, '0')}`,
			count: at < 7 ? 1 : 2,
		}));
		await render(DailyBars, { target: frame(640), props: { ...props, days: fortnight } });
		await expect.element(page.getByText('(up 100% from last week)')).toBeVisible();
		const points =
			document.querySelector('figure svg polyline')?.getAttribute('points')?.split(' ') ?? [];
		expect(points).toHaveLength(fortnight.length - 6);
	});

	it('says there is nothing to compare before a fortnight has passed', async () => {
		await render(DailyBars, { target: frame(640), props });
		await expect.element(page.getByText('(no data for last week)')).toBeVisible();
	});

	it('counts by the week over a year, named for the week, its trend from last month', async () => {
		const weeks = Array.from({ length: 8 }, (_, at) => ({
			day: new Date(Date.UTC(2026, 9, 1 + at * 7)).toISOString().slice(0, 10),
			count: at < 4 ? 10 : 15,
		}));
		await render(DailyBars, { target: frame(640), props: { ...props, days: weeks, per: 'week' } });
		await expect.element(page.getByText('(up 50% from last month)')).toBeVisible();
		await expect.element(page.getByText('4-week average')).toBeVisible();
		const columns = page.getByRole('group', { name: 'Sign-ups a day' }).getByRole('button');
		await expect
			.element(columns.nth(4))
			.toHaveAccessibleName('15 accounts, Week of Oct 29, +5 from the previous week');
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(DailyBars, { target: frame(640), props });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
