// The app's own styles: axe judges the switch as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagedView from './paged-view.svelte';
import { DARK_CLASS, frame, quickDwells, tourStep } from './test-frame';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const STOPS = [8, 45, 58].map((degrees) => ({
	id: String(degrees),
	label: `${degrees}°`,
	picture: { src: PIXEL },
	alt: `The country at ${degrees}° north.`,
}));
const props = { stops: STOPS, name: 'Latitude', start: STOPS.length - 1, width: 1, height: 1 };
const DWELL_MS = 40;
/** Long enough for a few dwells: a view still on the same stop after it has not moved on. */
const SETTLE_MS = 6 * DWELL_MS;

const shown = () =>
	page
		.getByRole('img')
		.elements()
		.map((img) => img.getAttribute('alt'));
const dwell = (target: HTMLElement) => target.querySelector<HTMLElement>('.dwell');
const settle = () => new Promise((done) => setTimeout(done, SETTLE_MS));
/** The view fills the frame it is given, as the page's panel gives it. */
const FRAME_PX = 320;

function framed(): HTMLElement {
	const target = frame();
	target.style.cssText = `position: relative; height: ${FRAME_PX}px`;
	return target;
}

describe('paged view', () => {
	it('off the tour opens at its start, chosen on the switch, and holds it', async () => {
		quickDwells(DWELL_MS);
		const target = framed();
		await render(PagedView, { target, props });
		expect(shown()).toEqual(['The country at 58° north.']);
		await expect.element(page.getByRole('radio', { name: '58°' })).toBeChecked();
		expect(dwell(target)).toBeNull();
		await settle();
		expect(shown()).toEqual(['The country at 58° north.']);
	});

	it('on the tour goes from the first stop to the last, a bar under the one shown, reports how far it is, and ends there', async () => {
		quickDwells(DWELL_MS);
		const tour = tourStep();
		const target = framed();
		await render(PagedView, { target, props: { ...props, tour: tour.step } });
		// A stop is shown for less time than a poll waits, so each change is noted as it is made.
		const seen = shown();
		const watcher = new MutationObserver(() =>
			seen.push(...shown().filter((alt) => !seen.includes(alt))),
		);
		watcher.observe(target, { subtree: true, attributeFilter: ['alt'] });
		onTestFinished(() => watcher.disconnect());
		expect(dwell(target)).toBeTruthy();
		await expect.poll(() => tour.reports.at(-1)).toBe(1);
		expect(seen).toEqual(STOPS.map(({ alt }) => alt));
		expect(tour.reports).toEqual([...tour.reports].sort((a, b) => a - b));
	});

	it('holds a stop a visitor chooses, and ends the tour', async () => {
		const tour = tourStep();
		const target = framed();
		await render(PagedView, { target, props: { ...props, tour: tour.step } });
		await page.getByRole('radio', { name: '45°' }).click();
		await expect.poll(shown).toEqual(['The country at 45° north.']);
		expect(dwell(target)).toBeNull();
		expect(tour.state.stopped).toBe(true);
	});

	// Regression: the switch's ground had tighter corners than the stops at its ends, and showed outside them.
	it('gives the ground of its switch the corners of the stops at its ends', async () => {
		await render(PagedView, { target: framed(), props });
		const ground = getComputedStyle(page.getByRole('group', { name: props.name }).element());
		const [first, , last] = page
			.getByRole('radio')
			.elements()
			.map((stop) => getComputedStyle(stop));
		expect(ground.borderTopLeftRadius).toBe(first?.borderTopLeftRadius);
		expect(ground.borderBottomLeftRadius).toBe(first?.borderBottomLeftRadius);
		expect(ground.borderTopRightRadius).toBe(last?.borderTopRightRadius);
		expect(ground.borderBottomRightRadius).toBe(last?.borderBottomRightRadius);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(PagedView, { target: framed(), props: { ...props, tour: tourStep().step } });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
