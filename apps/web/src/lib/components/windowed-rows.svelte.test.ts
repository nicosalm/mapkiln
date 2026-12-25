// The app's own styles place the rows.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import WindowedRowsPart from '../testing/windowed-rows-part.svelte';
import { ROWS_BEYOND } from './row-window';

const COUNT = 2_000;
const ROW_REM = 2;
const ROWS_SHOWN = 10;
const rowPx = () =>
	ROW_REM * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);

const scroller = () => page.getByTestId('scroller').element() as HTMLElement;
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-row]')];
const drawn = () => rows().map((row) => row.dataset.row);
const town = (index: number) => `Town ${index}`;
const button = (index: number) => page.getByRole('button', { name: town(index), exact: true });

/** The rows a person can see, by where they are on the page. */
function showing(): (string | undefined)[] {
	const view = scroller().getBoundingClientRect();
	return rows()
		.filter((row) => {
			const { top, bottom } = row.getBoundingClientRect();
			return bottom > view.top + 1 && top < view.bottom - 1;
		})
		.map((row) => row.dataset.row);
}
const townsFrom = (index: number) => Array.from({ length: ROWS_SHOWN }, (_, k) => town(index + k));

async function shown(props: { count?: number; keep?: string; abovePx?: number } = {}) {
	const part = await render(WindowedRowsPart, {
		count: COUNT,
		viewPx: ROWS_SHOWN * rowPx(),
		rowRem: ROW_REM,
		...props,
	});
	return part;
}

describe('a list that draws only the rows near what shows', () => {
	it('draws a screen of rows and a few more, and is as tall as all of them', async () => {
		await shown();
		await expect.poll(showing).toEqual(townsFrom(0));
		expect(drawn()).toHaveLength(ROWS_SHOWN + ROWS_BEYOND);
		expect(scroller().scrollHeight).toBe(COUNT * rowPx());
		expect(rows()[3]?.getAttribute('aria-posinset')).toBe('4');
		expect(rows()[3]?.getAttribute('aria-setsize')).toBe(String(COUNT));
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('draws the rows there wherever it is scrolled to, and lets go of the rest', async () => {
		await shown();
		for (const index of [900, COUNT - ROWS_SHOWN, 0]) {
			scroller().scrollTop = index * rowPx();
			await expect.poll(showing).toEqual(townsFrom(index));
			expect(drawn().length).toBeLessThanOrEqual(ROWS_SHOWN + ROWS_BEYOND * 2 + 1);
		}
	});

	it('draws every row of a short list', async () => {
		await shown({ count: ROWS_SHOWN });
		await expect.poll(drawn).toEqual(townsFrom(0));
	});

	it('goes on to the next row with the Tab key, past the rows first drawn, and back', async () => {
		await shown();
		await expect.poll(showing).toEqual(townsFrom(0));
		(button(0).element() as HTMLElement).focus();
		const steps = ROWS_SHOWN + ROWS_BEYOND + 3;
		for (let step = 1; step <= steps; step++) {
			await userEvent.keyboard('{Tab}');
			await expect.element(button(step)).toHaveFocus();
		}
		await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
		await expect.element(button(steps - 1)).toHaveFocus();
	});

	it('keeps the row that has the focus while it is scrolled out of view', async () => {
		await shown();
		await expect.poll(showing).toEqual(townsFrom(0));
		const first = button(0).element() as HTMLElement;
		first.focus();
		scroller().scrollTop = 900 * rowPx();
		await expect.poll(showing).toEqual(townsFrom(900));
		expect(document.activeElement).toBe(first);
		// It is where it was in the list, ahead of the rows that show.
		expect(drawn()[0]).toBe(town(0));
		await userEvent.keyboard('{Tab}');
		first.blur();
		await expect.poll(drawn).not.toContain(town(0));
	});

	it('draws the row to keep where it is in the list, so that it can be scrolled to', async () => {
		const part = await shown();
		await expect.poll(showing).toEqual(townsFrom(0));
		await part.rerender({ keep: town(1_200) });
		await expect.poll(drawn).toContain(town(1_200));
		document.querySelector(`[data-row="${town(1_200)}"]`)?.scrollIntoView({ block: 'start' });
		await expect.poll(showing).toEqual(townsFrom(1_200));
	});

	it('draws the rows that content above it uncovers when it gets shorter', async () => {
		const abovePx = (ROWS_SHOWN + ROWS_BEYOND * 2) * rowPx();
		const part = await shown({ abovePx });
		await expect.poll(() => scroller().scrollHeight).toBe(COUNT * rowPx() + abovePx);
		expect(showing()).toEqual([]);
		await part.rerender({ abovePx: 0 });
		await expect.poll(showing).toEqual(townsFrom(0));
	});

	it('draws the last rows when the list gets shorter than where it is scrolled to', async () => {
		const part = await shown();
		scroller().scrollTop = 1_500 * rowPx();
		await expect.poll(showing).toEqual(townsFrom(1_500));
		await part.rerender({ count: 40 });
		await expect.poll(showing).toEqual(townsFrom(40 - ROWS_SHOWN));
	});
});
