// The app's own styles: axe judges contrast as the bar is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../../testing/page-part.svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import AppBar from './app-bar.svelte';

const actions = createRawSnippet(() => ({
	render: () => '<button type="button">New world</button>',
}));

describe('the bar over a signed-in page', () => {
	it('names the page, leads one level up from the kiln, and holds the page’s actions', async () => {
		await render(PagePart, {
			target: frame(1024),
			props: {
				component: AppBar,
				props: { title: 'Account', up: { href: '/worlds', label: 'Your worlds' }, actions },
			},
		});
		await expect.element(page.getByRole('heading', { name: 'Account', level: 1 })).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Your worlds' }))
			.toHaveAttribute('href', '/worlds');
		await expect.element(page.getByRole('button', { name: 'New world' })).toBeVisible();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(PagePart, {
			target: frame(1024),
			props: {
				component: AppBar,
				props: { title: 'Admin', up: { href: '/worlds', label: 'Your worlds' } },
			},
		});
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
