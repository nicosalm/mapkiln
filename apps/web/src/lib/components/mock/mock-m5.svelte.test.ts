// The app's own styles: the notices' heights and axe read them as drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { MOCK_NOTICES, NOTICE_LABELS } from '../../account/mock-collab';
import PagePart from '../../testing/page-part.svelte';
import EditorNotices from './editor-notices.svelte';
import ShareDialog from './share-dialog.svelte';

async function shown(
	component: typeof EditorNotices | typeof ShareDialog,
	props: Record<string, unknown> = {},
) {
	const target = document.body.appendChild(document.createElement('div'));
	target.style.cssText = 'position: relative; width: 1200px; height: 600px';
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, { target, props: { component, props } });
}

describe('mock editor notices', () => {
	it('draws every notice at one height, with buttons or without', async () => {
		await shown(EditorNotices);
		const heights = new Set<number>();
		for (const notice of MOCK_NOTICES.filter((n) => n !== 'none')) {
			await page.getByRole('radio', { name: NOTICE_LABELS[notice] }).click();
			const box = page.getByRole('status').element().firstElementChild?.getBoundingClientRect();
			heights.add(Math.round(box?.height ?? 0));
		}
		expect([...heights]).toHaveLength(1);
	});
});

describe('mock share dialog', () => {
	it('shows the link once the world is shared by link, and how listing names its owner in the gallery', async () => {
		await shown(ShareDialog, { open: true, worldName: 'A world' });
		expect(page.getByRole('textbox', { name: 'Link to view this world' }).elements()).toHaveLength(
			0,
		);
		await page.getByRole('radio', { name: 'Link' }).click();
		await expect
			.element(page.getByRole('textbox', { name: 'Link to view this world' }))
			.toBeVisible();
		await page.getByRole('radio', { name: 'Gallery' }).click();
		await expect.element(page.getByText(/Listing shows the whole world/)).toBeVisible();
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		expect(
			(await axe.run(document.body, { rules: { region: { enabled: false } } })).violations,
		).toEqual([]);
	});
});
