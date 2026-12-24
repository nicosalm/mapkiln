import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { Toaster } from '#lib/components/ui/sonner/index.js';
import { notify } from './notify';

describe('notify', () => {
	it('shows an error toast with a description', async () => {
		render(Toaster);
		notify.error('Could not export', { description: 'The world is empty.' });
		await expect.element(page.getByText('The world is empty.')).toBeVisible();
	});
});
