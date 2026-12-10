// The app's own styles: axe judges contrast as the tabs are drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { keyboardBefore } from '../../testing/keyboard';
import { DARK_CLASS, frame } from '../landing/test-frame';
import PageTabs, { type PageTab } from './page-tabs.svelte';

const TABS: PageTab[] = [
	{ href: '/worlds', label: 'Worlds', current: false },
	{
		href: '/worlds?view=trash',
		label: 'Trash',
		current: true,
		count: { value: 3, unit: 'worlds' },
	},
];
const tab = (name: string) =>
	page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name });

describe('the views at the end of a page’s head', () => {
	it('lead each to its own address and mark the one open', async () => {
		await render(PageTabs, { target: frame(), props: { label: 'Views', tabs: TABS } });
		await expect.element(tab('Worlds')).toHaveAttribute('href', '/worlds');
		await expect.element(tab('Worlds')).not.toHaveAttribute('aria-current');
		await expect.element(tab('Trash 3 worlds')).toHaveAttribute('href', '/worlds?view=trash');
		await expect.element(tab('Trash 3 worlds')).toHaveAttribute('aria-current', 'page');
	});

	it('say a count with what it counts, and show the figure alone', async () => {
		await render(PageTabs, {
			target: frame(),
			props: {
				label: 'Views',
				tabs: [
					{
						href: '/a',
						label: 'Flags',
						current: false,
						count: { value: 1234, unit: 'waiting', pressing: true },
					},
				],
			},
		});
		const flags = tab('Flags 1,234 waiting');
		await expect.element(flags).toBeVisible();
		const unit = flags.element().querySelector('.sr-only');
		expect(unit?.textContent?.trim()).toBe('waiting');
	});

	it('are reached in order by the keyboard', async () => {
		const target = frame();
		await render(PageTabs, { target, props: { label: 'Views', tabs: TABS } });
		await keyboardBefore(target);
		await userEvent.tab();
		expect(document.activeElement).toBe(tab('Worlds').element());
		await userEvent.tab();
		expect(document.activeElement).toBe(tab('Trash 3 worlds').element());
	});

	it.each(['light', DARK_CLASS])(
		'pass axe in the %s theme, with a plain count and a pressing one',
		async (theme) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			await render(PageTabs, {
				target: frame(),
				props: {
					label: 'Views',
					tabs: [
						...TABS,
						{
							href: '/b',
							label: 'Flags',
							current: false,
							count: { value: 2, unit: 'waiting', pressing: true },
						},
					],
				},
			});
			expect((await axe.run(document.body)).violations).toEqual([]);
		},
	);
});
