import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import LinkedText from './linked-text.svelte';

const TEXT = 'Browse finished worlds in the Worlds gallery.';

describe('linked text', () => {
	it('leads to the page from the words its link names, the rest as written', async () => {
		const { container } = await render(LinkedText, {
			props: { text: TEXT, link: { label: 'Worlds gallery', href: '/gallery' } },
		});
		await expect
			.element(page.getByRole('link', { name: 'Worlds gallery' }))
			.toHaveAttribute('href', '/gallery');
		expect(container.textContent).toBe(TEXT);
	});

	it('shows the words alone where they do not hold the link’s', async () => {
		const { container } = await render(LinkedText, {
			props: { text: TEXT, link: { label: 'Pricing', href: '/pricing' } },
		});
		expect(page.getByRole('link').elements()).toHaveLength(0);
		expect(container.textContent).toBe(TEXT);
	});
});
