// The app's own styles: axe judges contrast as the dialog is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import { PRICING_PATH } from '../components/site/site';
import SupporterEnded from './supporter-ended.svelte';

async function shown() {
	const props = $state({ open: true });
	await render(SupporterEnded, { target: frame(), props });
	return props;
}

const word = () => page.getByRole('dialog', { name: 'Your Supporter plan has ended' });

describe('the word that Supporter has ended', () => {
	it('says what they keep, the plan they are on, and the way back to Supporter', async () => {
		await shown();
		await expect.element(word().getByText(/You keep all of your worlds/)).toBeVisible();
		await expect.element(word().getByRole('heading', { name: 'Free' })).toBeVisible();
		await expect.element(word().getByText('Tools, styles and typefaces')).toBeVisible();
		await expect
			.element(word().getByRole('link', { name: 'See pricing' }))
			.toHaveAttribute('href', PRICING_PATH);
		expect(document.querySelector('[data-slot="confetti"]')).toBeNull();
	});

	it.each([
		['its button', () => word().getByRole('button', { name: 'Get back to your worlds' }).click()],
		['Escape', () => userEvent.keyboard('{Escape}')],
	])('closes by %s', async (_way, close) => {
		const props = await shown();
		await expect.element(word()).toBeVisible();
		await close();
		await expect.element(word()).not.toBeInTheDocument();
		expect(props.open).toBe(false);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown();
		await expect.element(word()).toBeVisible();
		expect((await axe.run(word().element())).violations).toEqual([]);
	});
});
