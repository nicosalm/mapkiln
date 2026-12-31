import '../../../routes/layout.css';
import axe from 'axe-core';
import { expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../../testing/page-part.svelte';
import HeroMap from './hero-map.svelte';

/** A window the editor fits, and the one tests are given, where the page shows a recording. */
const LAPTOP = { widthPx: 1280, heightPx: 800 };
const PHONE = { widthPx: 414, heightPx: 896 };

vi.mock('./live-editor.svelte', () => {
	throw new Error('Failed to fetch dynamically imported module');
});

// Regression: where the editor's script did not load, "Opening the editor" stood for good over
// controls that did nothing.
it('says that the editor could not be opened, and offers to reload the page', async () => {
	const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
	const target = document.body.appendChild(document.createElement('main'));
	await page.viewport(LAPTOP.widthPx, LAPTOP.heightPx);
	onTestFinished(async () => {
		quiet.mockRestore();
		target.remove();
		await page.viewport(PHONE.widthPx, PHONE.heightPx);
	});
	await render(PagePart, { target, props: { component: HeroMap, props: {} } });
	await expect.element(page.getByRole('alert')).toHaveTextContent('Could not open the editor.');
	await expect.element(page.getByRole('button', { name: 'Reload the page' })).toBeVisible();
	expect(document.querySelector('[data-slot="loading-bar"]')).toBeNull();
	expect(document.querySelector('[inert]')).toBeNull();
	expect((await axe.run(document.body)).violations).toEqual([]);
});
