// The app's own styles: axe judges the bar and its readout as they are drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import LoadingBar from './loading-bar.svelte';

const SHOW_AFTER_MS = 60;
/** Long enough that a busy machine still reads what the wait was for before it makes way. */
const LINGER_MS = 1_500;
/** A wait is never this long in a test: with this to show after, nothing can come up. */
const NEVER_MS = 60_000;
/** A wait already this long when it is first shown. */
const UNDERWAY_MS = 400;
const WAIT = { label: 'Updating the map', done: 'Map updated' };

/** The bar as the editor's page holds it: inside the page's main part. */
async function shown(since: number | undefined, more: { showAfterMs?: number } = {}) {
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	const props = { ...WAIT, showAfterMs: SHOW_AFTER_MS, lingerMs: LINGER_MS, ...more };
	const screen = await render(LoadingBar, { target, props: { ...props, since } });
	return {
		/** The wait goes on, begins or ends: `since` is when it began, or nothing. */
		wait: (
			next: number | undefined,
			also: { quiet?: boolean; label?: string; done?: string } = {},
		) => screen.rerender({ since: next, ...also }),
	};
}

const bar = () => page.getByRole('progressbar');
const readout = () => document.querySelector('[data-slot="loading-readout"]')?.textContent?.trim();
const said = () => document.querySelector('[aria-live="polite"]')?.textContent?.trim();
const underway = () => performance.now() - UNDERWAY_MS;
const pastShowing = () => new Promise((resolve) => setTimeout(resolve, SHOW_AFTER_MS * 2));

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
			await expect.poll(readout).toBe('Updating the map...');
			const box = document.querySelector('[data-slot="loading-readout"]')?.getBoundingClientRect();
			const around = frame.getBoundingClientRect();
			const middle = around.top + around.height / 2;
			expect(box?.top).toBeGreaterThanOrEqual(around.top);
			expect(box?.bottom).toBeLessThanOrEqual(around.bottom);
			expect((box?.top ?? 0) > middle).toBe(readoutAt === 'bottom');
		},
	);

	it('says what is waited for, then that it is done, and makes way', async () => {
		const { wait } = await shown(underway());
		await expect.element(bar()).toHaveAccessibleName(WAIT.label);
		expect(readout()).toBe('Updating the map...');
		expect(said()).toBe('Updating the map...');
		await wait(undefined);
		await expect.poll(readout).toBe('Map updated');
		expect(said()).toBe('Map updated');
		await expect.element(bar()).not.toBeInTheDocument();
		await expect.poll(readout, { timeout: LINGER_MS * 2 }).toBeUndefined();
		expect(said()).toBe('');
	});

	it('shows nothing of a wait too short to follow', async () => {
		const { wait } = await shown(performance.now(), { showAfterMs: NEVER_MS });
		await pastShowing();
		expect(readout()).toBeUndefined();
		await wait(undefined);
		await pastShowing();
		expect(readout()).toBeUndefined();
		expect(said()).toBe('');
	});

	it('says nothing once a wait has come to nothing', async () => {
		const { wait } = await shown(underway());
		await expect.element(bar()).toBeVisible();
		await wait(undefined, { quiet: true });
		await expect.element(bar()).not.toBeInTheDocument();
		await pastShowing();
		expect(readout()).toBeUndefined();
	});

	it('names the wait that ended, though the next one is already named', async () => {
		const { wait } = await shown(underway());
		await expect.element(bar()).toBeVisible();
		await wait(undefined, { label: 'Opening the world', done: 'World opened' });
		await expect.poll(readout).toBe('Map updated');
		await wait(underway());
		await expect.poll(readout).toBe('Opening the world...');
	});

	it('has no accessibility violations, waiting and once the wait is over', async () => {
		const { wait } = await shown(underway());
		await expect.element(bar()).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await wait(undefined);
		await expect.poll(readout).toBe('Map updated');
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
