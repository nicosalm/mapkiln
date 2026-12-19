import { SITE } from '@map/shared';
import { expect, test } from '@playwright/test';

test('is titled by the product’s name and described by its tagline, its header leading home', async ({
	page,
}) => {
	await page.goto('/worlds');
	await expect(page).toHaveTitle(`Your worlds · ${SITE.name}`);
	await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', SITE.tagline);
	await expect(page.getByRole('banner').getByRole('link', { name: SITE.name })).toBeVisible();
});

test('switches between light and dark themes', async ({ page }) => {
	await page.goto('/worlds');
	const html = page.locator('html');
	const toggle = page.getByRole('button', { name: 'Dark theme' });
	const account = page.getByRole('button', { name: 'Account', exact: true });
	// A guest has the bar's button; someone signed in chooses in the account menu.
	await expect(toggle.or(account)).toBeVisible();
	const choose = async (dark: boolean) => {
		if (await toggle.count()) {
			if ((await toggle.getAttribute('aria-pressed')) !== String(dark)) await toggle.click();
			await expect(toggle).toHaveAttribute('aria-pressed', String(dark));
		} else {
			await account.click();
			await page.getByRole('menuitemradio', { name: dark ? 'Dark' : 'Light' }).click();
			await page.keyboard.press('Escape');
		}
	};

	await choose(false);
	await expect(html).not.toHaveClass(/dark/);
	await choose(true);
	await expect(html).toHaveClass(/dark/);
	await choose(false);
	await expect(html).not.toHaveClass(/dark/);
});

test('lists a guest’s own worlds alone, with no place held for worlds shared with them', async ({
	page,
}) => {
	await page.goto('/worlds');
	const own = page.getByRole('region', { name: 'Yours' });
	await expect(own.getByRole('button', { name: 'New world' })).toBeVisible();
	await expect(page.getByText('Shared with you')).toHaveCount(0);
	expect(await page.getByRole('main').getByRole('heading').allTextContents()).toEqual([
		'Your worlds',
	]);
});
