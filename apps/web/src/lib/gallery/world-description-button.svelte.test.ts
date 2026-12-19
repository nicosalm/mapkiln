import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { frame } from '../components/landing/test-frame';
import PagePart from '../testing/page-part.svelte';
import WorldDescriptionButton from './world-description-button.svelte';

const LONG = `${'Islands in a cold sea, '.repeat(40)}and the last of them.`;

describe('a listed world’s description', () => {
	// Regression: a description of up to 2,000 characters showed two lines on its card and nowhere else.
	it('opens whole from the world’s view, under its name and its owner’s', async () => {
		await render(PagePart, {
			target: frame(640),
			props: {
				component: WorldDescriptionButton,
				props: { worldName: 'Aldmark', ownerName: 'Ada Lane', description: LONG },
			},
		});
		await page.getByRole('button', { name: 'Description' }).click();
		const dialog = page.getByRole('dialog', { name: 'Aldmark' });
		await expect.element(dialog).toBeVisible();
		const text = dialog.element().textContent ?? '';
		expect(text).toContain('By Ada Lane');
		expect(text).toContain('and the last of them.');
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
