// The app's own styles: axe judges the button as it is drawn. The page's dark class is set by the
// root layout's mode watcher, which a component test leaves out: the end-to-end tests hold that.
import '../../routes/layout.css';
import axe from 'axe-core';
import { mode, setMode } from 'mode-watcher';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../testing/page-part.svelte';
import ThemeToggle from './theme-toggle.svelte';

async function shown() {
	const target = document.body.appendChild(document.createElement('div'));
	onTestFinished(() => {
		target.remove();
		setMode('system');
	});
	await render(PagePart, { target, props: { component: ThemeToggle } });
}

const toggle = () => page.getByRole('button', { name: 'Dark theme' });

describe('theme toggle', () => {
	it('turns the dark theme on and off with one press each, saying which it is', async () => {
		setMode('light');
		await shown();
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'false');
		await toggle().click();
		await expect.poll(() => mode.current).toBe('dark');
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'true');
		await toggle().click();
		await expect.poll(() => mode.current).toBe('light');
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'false');
	});

	it('passes axe', async () => {
		await shown();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
