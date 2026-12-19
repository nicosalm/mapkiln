// The app's own styles: axe judges the menu as it is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../testing/page-part.svelte';
import PersonMenu from './person-menu.svelte';

const PERSON = { id: '00000000-0000-4000-8000-000000000002', name: 'Bo Reyes', username: 'bo' };

async function shown(reportable: boolean) {
	const host = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		host.remove();
	});
	await render(PagePart, {
		target: host,
		props: { component: PersonMenu, props: { person: PERSON, mark: 'staff', reportable } },
	});
}

describe('a person’s menu', () => {
	it('opens from their avatar to their name and Report, which opens the report of them', async () => {
		await shown(true);
		await page.getByRole('button', { name: 'Bo Reyes, MapKiln staff' }).click();
		const menu = page.getByRole('menu');
		await expect.element(menu.getByText('@bo')).toBeVisible();
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		expect(
			(await axe.run(document.body, { rules: { region: { enabled: false } } })).violations,
		).toEqual([]);
		await menu.getByRole('menuitem', { name: 'Report...' }).click();
		await expect.element(page.getByRole('dialog', { name: 'Report Bo Reyes' })).toBeVisible();
	});

	it('is the avatar alone where nobody may report them, with nothing to press', async () => {
		await shown(false);
		expect(page.getByRole('button').elements()).toEqual([]);
	});
});
