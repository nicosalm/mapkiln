// The app's own styles: axe judges the switch as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import LatitudeView from './latitude-view.svelte';
import { DARK_CLASS, frame } from './test-frame';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const STOPS = [8, 45, 58].map((degrees) => ({
	degrees,
	sources: [{ src: PIXEL, width: 1 }],
	alt: `The country at ${degrees}° north.`,
}));
const props = { stops: STOPS, start: 58, width: 1, height: 1, sizes: '100vw' };
const shown = () =>
	page
		.getByRole('img')
		.elements()
		.map((img) => img.getAttribute('alt'));
const dwell = (target: HTMLElement) => target.querySelector<HTMLElement>('.dwell');

describe('latitude view', () => {
	it('opens at its start and pages on to the next latitude each time its dwell bar fills, round to the first', async () => {
		const target = frame();
		await render(LatitudeView, { target, props });
		expect(shown()).toEqual(['The country at 58° north.']);
		for (const degrees of [8, 45, 58]) {
			await expect.poll(() => dwell(target)).toBeTruthy();
			dwell(target)?.dispatchEvent(new AnimationEvent('animationend', { bubbles: true }));
			await expect.poll(shown).toEqual([`The country at ${degrees}° north.`]);
		}
	});

	it('stops paging for good once a latitude is chosen', async () => {
		const target = frame();
		await render(LatitudeView, { target, props });
		await page.getByRole('radio', { name: '45°' }).click();
		await expect.poll(shown).toEqual(['The country at 45° north.']);
		expect(dwell(target)).toBeNull();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(LatitudeView, { target: frame(), props });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
