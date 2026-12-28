// The app's own styles: axe judges the tabs as they are drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { createRawSnippet } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import FeatureTabs, { type Feature } from './feature-tabs.svelte';
import { DARK_CLASS, frame, quickDwells } from './test-frame';
import type { TourStep } from './tour';

const FEATURES = [
	{
		id: 'rivers',
		label: 'Rivers',
		heading: 'Rivers find their course.',
		text: 'Rain runs downhill.',
	},
	{
		id: 'names',
		label: 'Names',
		heading: 'Click a place and type its name.',
		text: 'Names follow what they name.',
	},
	{
		id: 'styles',
		label: 'Styles',
		heading: 'Switch a style at any time.',
		text: 'Nothing else changes.',
	},
] as const;
const LINGERING = FEATURES.map((feature) => ({ ...feature, lingers: 'look' as const }));
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const LINGER_MS = 40;
/** Long enough for a few lingers: a tour still on the same tab after it has not moved on. */
const SETTLE_MS = 6 * LINGER_MS;

/** The step each panel was drawn with, the latest last. */
let steps: TourStep[] = [];
const panel = createRawSnippet((id: () => string, tour: () => TourStep) => ({
	render: () => `<p>Picture of ${id()}</p>`,
	setup: () => {
		steps.push(tour());
	},
}));

async function shown(features: readonly Feature<string>[] = FEATURES, more = {}) {
	steps = [];
	await render(FeatureTabs, {
		target: frame(),
		props: { features, chosen: 'rivers', label: 'What MapKiln does', panel, ...more },
	});
	page.getByRole('tabpanel').element().scrollIntoView();
}

const bar = () => document.querySelector('[role="tab"] .dwell');
const settle = () => new Promise((done) => setTimeout(done, SETTLE_MS));

const selected = () =>
	page
		.getByRole('tab')
		.elements()
		.filter((tab) => tab.getAttribute('aria-selected') === 'true')
		.map((tab) => tab.textContent?.trim());

describe('the list of what MapKiln does', () => {
	it('shows the chosen feature’s heading, words and picture, and another once its tab is clicked', async () => {
		await shown();
		expect(selected()).toEqual(['Rivers']);
		await expect
			.element(page.getByRole('heading', { name: 'Rivers find their course.' }))
			.toBeVisible();
		await expect.element(page.getByRole('tabpanel')).toHaveTextContent('Picture of rivers');
		await page.getByRole('tab', { name: 'Names' }).click();
		expect(selected()).toEqual(['Names']);
		await expect.element(page.getByText('Names follow what they name.')).toBeVisible();
		await expect.element(page.getByRole('tabpanel')).toHaveAccessibleName('Names');
	});

	it('goes from tab to tab by the arrow keys, round the ends, and to the ends by Home and End, one stop of the Tab key', async () => {
		await shown();
		(page.getByRole('tab', { name: 'Rivers' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(page.getByRole('tab', { name: 'Names' })).toHaveFocus();
		expect(selected()).toEqual(['Names']);
		await userEvent.keyboard('{End}');
		await expect.element(page.getByRole('tab', { name: 'Styles' })).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(page.getByRole('tab', { name: 'Rivers' })).toHaveFocus();
		await userEvent.keyboard('{ArrowUp}');
		expect(selected()).toEqual(['Styles']);
		await userEvent.keyboard('{Home}');
		expect(selected()).toEqual(['Rivers']);
		const stops = page
			.getByRole('tab')
			.elements()
			.filter((tab) => tab.getAttribute('tabindex') === '0');
		expect(stops.map((tab) => tab.textContent?.trim())).toEqual(['Rivers']);
	});

	// Regression: each feature's words had a height of their own, and the picture on a phone, and
	// everything under the section, moved up and down as the tour went on.
	it('keeps its height whichever feature is shown, and shows the words of that one alone', async () => {
		const long = Array.from({ length: 30 }, () => 'Rain runs downhill.').join(' ');
		await shown([FEATURES[0], { ...FEATURES[1], text: long }, FEATURES[2]]);
		const list = page.getByRole('tablist').element().parentElement as HTMLElement;
		const heights = new Set<number>();
		for (const { label, heading } of FEATURES) {
			await page.getByRole('tab', { name: label }).click();
			await expect.element(page.getByRole('heading', { name: heading })).toBeVisible();
			expect(page.getByRole('heading').elements()).toHaveLength(1);
			heights.add(list.getBoundingClientRect().height);
		}
		expect(heights.size).toBe(1);
	});

	it('tours the features by itself, a bar under the tab shown, round from the last to the first', async () => {
		quickDwells(LINGER_MS);
		await shown(LINGERING);
		expect(bar()?.closest('[role="tab"]')?.textContent?.trim()).toBe('Rivers');
		for (const label of ['Names', 'Styles', 'Rivers']) await expect.poll(selected).toEqual([label]);
	});

	it('moves on once the panel shown reports it is through, and lets go of a panel no longer shown', async () => {
		await shown();
		const rivers = steps.at(-1);
		await expect
			.poll(() => {
				rivers?.report(1);
				return selected();
			})
			.toEqual(['Names']);
		rivers?.report(1);
		await settle();
		expect(selected()).toEqual(['Names']);
	});

	// Regression: the frame stood empty for up to 0.4 s at every change while the next picture came.
	it('reads what comes next while a feature is shown, and a tab’s picture as the pointer comes to it', async () => {
		const asked: string[] = [];
		const firstPictures = (id: string) => {
			asked.push(id);
			return [{ src: PIXEL }];
		};
		await shown(FEATURES, { firstPictures });
		await expect.poll(() => asked).toContain('names');
		// The pointer stands where the last test left it, which may be over a tab.
		await page.getByRole('tabpanel').hover();
		asked.length = 0;
		await page.getByRole('tab', { name: 'Styles' }).hover();
		expect(asked).toEqual(['styles']);
	});

	it('hands control to a visitor who chooses a tab: the bar goes, and it moves on no more', async () => {
		quickDwells(LINGER_MS);
		await shown(LINGERING);
		await page.getByRole('tab', { name: 'Styles' }).click();
		expect(bar()).toBeNull();
		expect(steps.at(-1)?.on).toBe(false);
		await settle();
		expect(selected()).toEqual(['Styles']);
	});

	it('rests while the focus is in the list, so nothing focused is taken away', async () => {
		quickDwells(LINGER_MS);
		await shown(LINGERING);
		(page.getByRole('tab', { name: 'Rivers' }).element() as HTMLElement).focus();
		await settle();
		expect(selected()).toEqual(['Rivers']);
		(document.activeElement as HTMLElement).blur();
		await expect.poll(selected).toEqual(['Names']);
	});

	it('does not tour where motion is unwanted', async () => {
		vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(true);
		onTestFinished(() => {
			vi.restoreAllMocks();
		});
		quickDwells(LINGER_MS);
		await shown(LINGERING);
		expect(bar()).toBeNull();
		await settle();
		expect(selected()).toEqual(['Rivers']);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
