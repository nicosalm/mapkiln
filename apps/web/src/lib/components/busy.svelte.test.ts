// The app's own styles: the dot pulses by an animation the stylesheet names, and a button sets its parts apart.
import '../../routes/layout.css';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Busy from './busy.svelte';
import { frame } from './landing/test-frame';
import { Button } from './ui/button/index.js';

const saving = createRawSnippet(() => ({ render: () => '<span>Saving</span>' }));

const dot = () => document.querySelector<HTMLElement>('[data-slot="busy"] [data-busy-dot]');

describe('the name of something being done', () => {
	it('is read with the ellipsis its dots stand for, in a button as anywhere', async () => {
		const busy = createRawSnippet(() => ({ render: () => '<span data-busy-host></span>' }));
		await render(Button, { target: frame(), props: { children: busy } });
		const host = document.querySelector('[data-busy-host]') as HTMLElement;
		await render(Busy, { target: host, props: { children: saving } });
		await expect
			.element(page.getByRole('button', { name: 'Saving...', exact: true }))
			.toBeVisible();
	});

	it('keeps its ellipsis still, with one dot beside it, centered on the name, that brightens and dims', async () => {
		await render(Busy, { target: frame(), props: { children: saving } });
		const name = page.getByText('Saving...', { exact: true });
		await expect.element(name).toBeVisible();
		expect(getComputedStyle(name.element()).animationName).toBe('none');
		const shown = dot() as HTMLElement;
		expect(getComputedStyle(shown).animationName).toBe('busy-pulse');
		const box = shown.getBoundingClientRect();
		const line = name.element().getBoundingClientRect();
		expect(Math.abs(box.top + box.height / 2 - (line.top + line.height / 2))).toBeLessThanOrEqual(
			1,
		);
		expect(box.left).toBeGreaterThan(line.right);
	});
});
