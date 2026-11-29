import { SITE } from '@map/shared';
import { expect, test } from '@playwright/test';

test('is titled by the product’s name and described by its tagline, which stands beside the name', async ({
	page,
}) => {
	await page.goto('/');
	await expect(page).toHaveTitle(`Your worlds · ${SITE.name}`);
	await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', SITE.tagline);
	const banner = page.getByRole('banner');
	await expect(banner.getByRole('link', { name: SITE.name })).toBeVisible();
	await expect(banner.getByText(SITE.tagline, { exact: true })).toBeVisible();
});

test('switches between light and dark themes', async ({ page }) => {
	await page.goto('/');
	const html = page.locator('html');

	await page.getByRole('button', { name: 'Theme' }).click();
	await page.getByRole('menuitemradio', { name: 'Dark' }).click();
	await expect(html).toHaveClass(/dark/);

	await page.getByRole('button', { name: 'Theme' }).click();
	await page.getByRole('menuitemradio', { name: 'Light' }).click();
	await expect(html).not.toHaveClass(/dark/);
});

test('lists two sets of worlds: your own, and those shared with you, which holds its place for now', async ({
	page,
}) => {
	await page.goto('/');
	const own = page.getByRole('region', { name: 'Your worlds' });
	await expect(own.getByRole('button', { name: 'New world' }).first()).toBeVisible();
	const shared = page.getByRole('region', { name: 'Shared with you' });
	await expect(shared).toContainText('Nothing is shared with you yet');
	await expect(shared).toContainText('to view or to edit');
	// Sharing is not built yet: nothing there looks as if it could be pressed.
	await expect(shared.getByRole('button')).toHaveCount(0);
	await expect(shared.getByRole('link')).toHaveCount(0);
	const headings = await page.getByRole('heading').allTextContents();
	expect(headings.slice(0, 3)).toEqual(['Worlds', 'Your worlds', 'Shared with you']);
});
