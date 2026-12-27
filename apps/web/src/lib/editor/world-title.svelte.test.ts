import '../../routes/layout.css';
import axe from 'axe-core';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import PagePart from '../testing/page-part.svelte';
import WorldTitle from './world-title.svelte';

it.each(['light', DARK_CLASS])(
	'opens the world’s details by its name from the keyboard, and passes axe in the %s theme',
	async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		const ontoggle = vi.fn();
		await render(PagePart, {
			target: frame(),
			props: { component: WorldTitle, props: { name: 'Hollin', open: false, ontoggle } },
		});
		await userEvent.keyboard('{Tab}{Enter}');
		expect(ontoggle).toHaveBeenCalledOnce();
		const name = page.getByRole('heading', { level: 1 }).getByRole('button', { name: 'Hollin' });
		await expect.element(name).toHaveAccessibleDescription('World details');
		await expect.element(name).toHaveAttribute('aria-expanded', 'false');
		// Its tooltip is portaled to the body, outside the test's landmarks, as it is in the app.
		const rules = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, rules)).violations).toEqual([]);
	},
);
