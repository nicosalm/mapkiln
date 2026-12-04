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

test('lists two sets of worlds: your own, and those shared with you, which holds its place for now', async ({
	page,
}) => {
	await page.goto('/worlds');
	const own = page.getByRole('region', { name: 'Yours' });
	await expect(own.getByRole('button', { name: 'New world' }).first()).toBeVisible();
	const shared = page.getByRole('region', { name: 'Shared with you' });
	await expect(shared.getByRole('heading', { name: 'Shared with you' })).toBeVisible();
	await expect(shared).toContainText('Nothing is shared with you yet');
	// Sharing is not built yet: nothing there looks as if it could be pressed.
	await expect(shared.getByRole('button')).toHaveCount(0);
	await expect(shared.getByRole('link')).toHaveCount(0);
	const headings = await page.getByRole('heading').allTextContents();
	expect(headings.slice(0, 3)).toEqual(['Your worlds', 'Yours', 'Shared with you']);
});
