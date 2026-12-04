// The app's own styles: axe judges contrast as the chart is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import DailyBars from './daily-bars.svelte';

const DAYS = [
	{ day: '2026-12-01', count: 3 },
	{ day: '2026-12-02', count: 0 },
	{ day: '2026-12-03', count: 1 },
];
const props = { title: 'Sign-ups a day', days: DAYS, units: ['account', 'accounts'] as const };
const tooltip = () => document.querySelector('figure p.bg-foreground')?.textContent?.trim() ?? '';

describe('a count a day', () => {
	it('names each day by its count, a column for each day with any', async () => {
		await render(DailyBars, { target: frame(640), props });
		const days = page.getByRole('group', { name: 'Sign-ups a day' }).getByRole('button');
		await expect.poll(() => days.elements().length).toBe(DAYS.length);
		await expect.element(days.nth(0)).toHaveAccessibleName('3 accounts, Dec 1');
		await expect.element(days.nth(2)).toHaveAccessibleName('1 account, Dec 3');
		expect(document.querySelectorAll('figure svg path')).toHaveLength(2);
	});

	it('goes from day to day by the arrow keys, from one stop at the latest', async () => {
		await render(DailyBars, { target: frame(640), props });
		const days = page.getByRole('group', { name: 'Sign-ups a day' }).getByRole('button');
		await expect.poll(() => days.elements().map((day) => day.tabIndex)).toEqual([-1, -1, 0]);
		(days.nth(2).element() as HTMLElement).focus();
		await expect.poll(tooltip).toBe('1 account Dec 3');
		await userEvent.keyboard('{ArrowLeft}');
		await expect.element(days.nth(1)).toHaveFocus();
		await expect.poll(tooltip).toBe('0 accounts Dec 2');
		await userEvent.keyboard('{Home}');
		await expect.element(days.nth(0)).toHaveFocus();
		await userEvent.keyboard('{End}');
		await expect.element(days.nth(2)).toHaveFocus();
	});

	it('shows a day’s count beside the pointer, and every count in the table', async () => {
		await render(DailyBars, { target: frame(640), props });
		await page.getByRole('button', { name: '3 accounts, Dec 1' }).hover();
		await expect.poll(tooltip).toBe('3 accounts Dec 1');
		await page.getByText('As a table').click();
		await expect.poll(() => page.getByRole('row').elements().length).toBe(DAYS.length + 1);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(DailyBars, { target: frame(640), props });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
