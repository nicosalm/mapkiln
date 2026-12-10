// The app's own styles: the dots move by an animation the stylesheet names, and a button sets its parts apart.
import '../../routes/layout.css';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Busy from './busy.svelte';
import { frame } from './landing/test-frame';
import { Button } from './ui/button/index.js';

const saving = createRawSnippet(() => ({ render: () => '<span>Saving</span>' }));

const dots = () => [
	...document.querySelectorAll<HTMLElement>('[data-slot="busy"] [role="img"] > span'),
];

describe('the name of something being done', () => {
	it('is read with the ellipsis its dots stand for, in a button as anywhere', async () => {
		const busy = createRawSnippet(() => ({ render: () => '<span data-busy-host></span>' }));
		await render(Button, { target: frame(), props: { children: busy } });
		const host = document.querySelector('[data-busy-host]') as HTMLElement;
		await render(Busy, { target: host, props: { children: saving } });
		await expect.element(page.getByRole('button', { name: 'Saving…', exact: true })).toBeVisible();
	});

	it('brings its three dots up in turn, each a little after the one before', async () => {
		await render(Busy, { target: frame(), props: { children: saving } });
		const runs = dots().map((dot) => getComputedStyle(dot));
		expect(runs).toHaveLength(3);
		expect(new Set(runs.map((run) => run.animationName))).toEqual(new Set(['busy-dot']));
		const delays = runs.map((run) => Number.parseFloat(run.animationDelay));
		expect(delays[0]).toBe(0);
		expect(delays[1]).toBeGreaterThan(0);
		expect((delays[2] ?? 0) - (delays[1] ?? 0)).toBeCloseTo(delays[1] ?? 0);
	});
});
