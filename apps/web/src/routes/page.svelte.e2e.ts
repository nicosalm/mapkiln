import { expect, test } from '@playwright/test';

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
