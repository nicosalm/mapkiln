// The app's own styles: axe judges the head as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import PageHead from './page-head.svelte';

const actions = createRawSnippet(() => ({
	render: () => '<button type="button" style="height: 32px">New world</button>',
}));
const line = createRawSnippet(() => ({
	render: () => '<span>Worlds people chose to share.</span>',
}));

const ruleY = () =>
	Math.round(document.querySelector('main header > div')?.getBoundingClientRect().bottom ?? 0);

describe('a page’s head', () => {
	it('names the page as its one heading, with what acts on it at the row’s other end', async () => {
		await render(PageHead, { target: frame(), props: { title: 'Your worlds', actions } });
		const name = page.getByRole('heading', { name: 'Your worlds', level: 1 });
		await expect.element(name).toBeVisible();
		const action = page.getByRole('button', { name: 'New world' }).element();
		expect(action.getBoundingClientRect().left).toBeGreaterThan(
			name.element().getBoundingClientRect().right,
		);
		expect(page.getByRole('banner').elements()).toEqual([]);
	});

	it('draws its rule at one height with actions or without', async () => {
		await render(PageHead, { target: frame(), props: { title: 'Account' } });
		const bare = ruleY();
		document.querySelector('main')?.remove();
		await render(PageHead, { target: frame(), props: { title: 'Your worlds', actions } });
		expect(ruleY()).toBe(bare);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme, with its line', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(PageHead, {
			target: frame(),
			props: { title: 'Gallery', actions, children: line },
		});
		await expect.element(page.getByText('Worlds people chose to share.')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
