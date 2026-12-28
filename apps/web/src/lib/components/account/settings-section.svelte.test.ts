import '../../../routes/layout.css';
import axe from 'axe-core';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import SettingsSection from './settings-section.svelte';

const LAPTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const said = (html: string) => createRawSnippet(() => ({ render: () => html }));

async function shown({ width, height }: typeof LAPTOP) {
	await page.viewport(width, height);
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(async () => {
		target.remove();
		await page.viewport(LAPTOP.width, LAPTOP.height);
	});
	await render(SettingsSection, {
		target,
		props: { id: 'data', title: 'Your data', children: said('<p>Export everything</p>') },
	});
	const heading = page.getByRole('heading', { name: 'Your data' }).element();
	return {
		heading: heading.getBoundingClientRect(),
		setting: page.getByText('Export everything').element().getBoundingClientRect(),
	};
}

describe('a section of account settings', () => {
	it('is named by its heading, which stands beside its settings on a laptop', async () => {
		const { heading, setting } = await shown(LAPTOP);
		await expect.element(page.getByRole('region', { name: 'Your data' })).toBeVisible();
		expect(setting.left).toBeGreaterThan(heading.right);
		const options = { rules: { 'page-has-heading-one': { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	it('has its heading over its settings on a phone', async () => {
		const { heading, setting } = await shown(PHONE);
		expect(setting.top).toBeGreaterThan(heading.bottom);
		expect(setting.left).toBeCloseTo(heading.left);
	});
});
