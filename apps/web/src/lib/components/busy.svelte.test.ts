// The app's own styles: a button sets its parts apart.
import '../../routes/layout.css';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Busy from './busy.svelte';
import { frame } from './landing/test-frame';
import { Button } from './ui/button/index.js';

const saving = createRawSnippet(() => ({ render: () => '<span>Saving</span>' }));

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
});
