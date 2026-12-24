// The app's own styles: axe judges the bar and its counter as they are drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import LoadingBar, { seconds } from './loading-bar.svelte';

const SHOW_AFTER_MS = 60;
/** Long enough that a busy machine still reads the time a wait took before it makes way. */
const LINGER_MS = 1_500;
/** A wait is never this long in a test: with this to show after, nothing can come up. */
const NEVER_MS = 60_000;
const MS_PER_SECOND = 1_000;
/** A wait already this long when it is first shown. */
const UNDERWAY_MS = 400;
/** Longer than a frame lasts. */
const FRAME_MS = 50;
/**
 * The least such a wait may read, in seconds. It is timed by the frame it is shown in, whose time
 * is when that frame began: a little before the wait was read as already so long.
 */
const LEAST_READ_S = (UNDERWAY_MS - FRAME_MS) / MS_PER_SECOND;
const WAIT = { label: 'Updating the map', done: 'Map updated' };

/** The bar as the editor's page holds it: inside the page's main part. */
async function shown(
	since: number | undefined,
	more: { quiet?: boolean; showAfterMs?: number } = {},
) {
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	const props = { ...WAIT, showAfterMs: SHOW_AFTER_MS, lingerMs: LINGER_MS, ...more };
	const screen = await render(LoadingBar, { target, props: { ...props, since } });
	return {
		/** The wait goes on, begins or ends: `since` is when it began, or nothing. */
		wait: (next: number | undefined, quiet = false) => screen.rerender({ since: next, quiet }),
	};
}

const bar = () => page.getByRole('progressbar', { name: WAIT.label });
const readout = () => document.querySelector('[data-slot="loading-readout"]')?.textContent?.trim();
const time = () => document.querySelector('[data-slot="loading-time"]')?.textContent?.trim();
const said = () => document.querySelector('[aria-live="polite"]')?.textContent?.trim();
const underway = () => performance.now() - UNDERWAY_MS;

describe('seconds', () => {
	it('writes a time in seconds to the hundredth', () => {
		expect(seconds(1_234)).toBe('1.23 s');
		expect(seconds(400)).toBe('0.40 s');
		expect(seconds(61_000)).toBe('61.00 s');
		expect(seconds(0)).toBe('0.00 s');
		expect(seconds(-20)).toBe('0.00 s');
	});
});

describe('loading bar', () => {
	// Regression: the readout was positioned against the bar's own box, which is two pixels tall, so
	// it sat above the landing page's map and was clipped.
	it.each(['top', 'bottom'] as const)(
		'keeps its readout inside what waits, at the %s left',
		async (readoutAt) => {
			const frame = document.body.appendChild(document.createElement('div'));
			frame.style.cssText = 'position: relative; width: 400px; height: 300px; overflow: hidden;';
			onTestFinished(() => {
				frame.remove();
			});
			await render(LoadingBar, {
				target: frame,
				props: { ...WAIT, showAfterMs: SHOW_AFTER_MS, since: underway(), readoutAt },
			});
			await expect.poll(readout).toMatch(/^Updating the map/);
			const box = document.querySelector('[data-slot="loading-readout"]')?.getBoundingClientRect();
			const around = frame.getBoundingClientRect();
			const middle = around.top + around.height / 2;
			expect(box?.top).toBeGreaterThanOrEqual(around.top);
			expect(box?.bottom).toBeLessThanOrEqual(around.bottom);
			expect((box?.top ?? 0) > middle).toBe(readoutAt === 'bottom');
		},
	);

	it('shows nothing while nothing is waited for', async () => {
		await shown(undefined);
		await expect.element(bar()).not.toBeInTheDocument();
		expect(readout()).toBeUndefined();
		expect(said()).toBe('');
	});

	it('shows nothing for a wait too short to follow, and says nothing of it afterwards', async () => {
		const { wait } = await shown(performance.now(), { showAfterMs: NEVER_MS });
		expect(readout()).toBeUndefined();
		await wait(undefined);
		await new Promise((resolve) => setTimeout(resolve, SHOW_AFTER_MS * 2));
		expect(readout()).toBeUndefined();
		expect(said()).toBe('');
	});

	it('shows a bar, what is waited for, and how long it has taken to the hundredth of a second', async () => {
		await shown(underway());
		await expect.element(bar()).toBeVisible();
		await expect.element(bar()).not.toHaveAttribute('aria-valuenow');
		await expect.poll(() => readout()).toMatch(/^Updating the map\s+\d+\.\d{2} s$/);
		expect(said()).toBe('Updating the map...');
		// The counter runs.
		const first = Number.parseFloat(time() ?? '');
		expect(first).toBeGreaterThanOrEqual(LEAST_READ_S);
		await expect.poll(() => Number.parseFloat(time() ?? '')).toBeGreaterThan(first);
	});

	it('comes up once a wait has lasted long enough to follow, and not before', async () => {
		const FOLLOWED_MS = 500;
		const began = performance.now();
		await shown(began, { showAfterMs: FOLLOWED_MS });
		// However long the page took to draw, nothing shows before the wait is that old.
		if (performance.now() - began < FOLLOWED_MS) expect(readout()).toBeUndefined();
		await expect.element(bar()).toBeVisible();
		expect(Number.parseFloat(time() ?? '')).toBeGreaterThanOrEqual(FOLLOWED_MS / MS_PER_SECOND);
	});

	it('says how long the wait took once it is over, then makes way', async () => {
		const { wait } = await shown(underway());
		await expect.element(bar()).toBeVisible();
		await wait(undefined);
		await expect.poll(() => readout()).toMatch(/^Map updated in\s+\d+\.\d{2} s$/);
		await expect.element(bar()).not.toBeInTheDocument();
		const took = Number.parseFloat(time() ?? '');
		expect(took).toBeGreaterThanOrEqual(LEAST_READ_S);
		expect(said()).toBe(`Map updated in ${took.toFixed(2)} s`);
		// The time stands still: it is what the wait took, not a clock.
		await new Promise((resolve) => setTimeout(resolve, LINGER_MS / 4));
		expect(Number.parseFloat(time() ?? '')).toBe(took);
		await expect.poll(() => readout(), { timeout: LINGER_MS * 2 }).toBeUndefined();
		expect(said()).toBe('');
	});

	it('says nothing of a wait that came to nothing', async () => {
		const { wait } = await shown(underway());
		await expect.element(bar()).toBeVisible();
		await wait(undefined, true);
		await expect.element(bar()).not.toBeInTheDocument();
		await new Promise((resolve) => setTimeout(resolve, SHOW_AFTER_MS * 2));
		expect(readout()).toBeUndefined();
	});

	it('counts the next wait from its own beginning, with the last one’s time out of the way', async () => {
		const { wait } = await shown(underway());
		await expect.element(bar()).toBeVisible();
		await wait(undefined);
		await expect.poll(() => readout()).toMatch(/^Map updated in/);
		const began = performance.now();
		await wait(began);
		await expect.element(bar()).toBeVisible();
		expect(readout()).toMatch(/^Updating the map/);
		// Counted from the new beginning: the first wait began well before that.
		const counted = Number.parseFloat(time() ?? '');
		expect(counted).toBeLessThanOrEqual((performance.now() - began) / MS_PER_SECOND + 0.01);
	});

	it('has no accessibility violations, waiting and once the wait is over', async () => {
		const { wait } = await shown(underway());
		await expect.element(bar()).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await wait(undefined);
		await expect.poll(() => readout()).toMatch(/^Map updated in/);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
