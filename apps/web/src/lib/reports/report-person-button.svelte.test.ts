// The app's own styles: axe judges the button as it is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../testing/page-part.svelte';
import ReportPersonButton from './report-person-button.svelte';

async function shown() {
	const host = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		host.remove();
	});
	await render(PagePart, {
		target: host,
		props: {
			component: ReportPersonButton,
			props: { accountId: '00000000-0000-4000-8000-000000000002', name: 'Bo Reyes' },
		},
	});
}

describe('reporting a person from their profile', () => {
	it('opens the report of them from the keyboard, and passes axe', async () => {
		await shown();
		const button = page.getByRole('button', { name: 'Report' });
		expect(
			(await axe.run(document.body, { rules: { region: { enabled: false } } })).violations,
		).toEqual([]);
		(button.element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(page.getByRole('dialog', { name: 'Report Bo Reyes' })).toBeVisible();
	});
});
