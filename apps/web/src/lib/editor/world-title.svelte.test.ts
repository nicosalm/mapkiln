import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import PagePart from '../testing/page-part.svelte';
import WorldTitle from './world-title.svelte';

const shown = (props: { name: string; onopen?: () => void }) =>
	render(PagePart, { target: frame(), props: { component: WorldTitle, props } });

describe('the world’s name in the bar', () => {
	it('is plain words for someone who may not change the world', async () => {
		await shown({ name: 'Hollin' });
		await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent('Hollin');
		expect(page.getByRole('button').elements()).toEqual([]);
	});

	it.each(['light', DARK_CLASS])(
		'opens the world’s details from the keyboard, and passes axe in the %s theme',
		async (theme) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			const onopen = vi.fn();
			await shown({ name: 'Hollin', onopen });
			await userEvent.keyboard('{Tab}{Enter}');
			expect(onopen).toHaveBeenCalledOnce();
			await expect
				.element(page.getByRole('button', { name: 'Hollin' }))
				.toHaveAccessibleDescription('World details');
			// Its tooltip is portaled to the body, outside the test's landmarks, as it is in the app.
			const rules = { rules: { region: { enabled: false } } };
			expect((await axe.run(document.body, rules)).violations).toEqual([]);
		},
	);
});
