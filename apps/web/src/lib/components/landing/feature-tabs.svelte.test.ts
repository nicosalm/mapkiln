// The app's own styles: axe judges the tabs as they are drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import FeatureTabs from './feature-tabs.svelte';
import { DARK_CLASS, frame } from './test-frame';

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
const panel = createRawSnippet((id: () => string) => ({
	render: () => `<p>Picture of ${id()}</p>`,
}));

async function shown() {
	await render(FeatureTabs, {
		target: frame(1024),
		props: { features: FEATURES, chosen: 'rivers', label: 'What MapKiln does', panel },
	});
}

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

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
