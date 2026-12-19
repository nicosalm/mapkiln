import { expect, test } from '@playwright/test';

const NOT_FOUND = 404;

test('an address with no page says so in the site’s frame, with the way home', async ({ page }) => {
	const response = await page.goto('/no-such-page');
	expect(response?.status()).toBe(NOT_FOUND);
	await expect(page.getByRole('heading', { name: 'Page not found', level: 1 })).toBeVisible();
	await expect(
		page.getByRole('main').getByRole('link', { name: 'Go to the home page' }),
	).toHaveAttribute('href', '/');
	await expect(
		page.getByRole('banner').getByRole('link', { name: 'Worlds gallery' }),
	).toBeVisible();
	await expect(page.getByRole('contentinfo')).toBeVisible();
});

test('every answer, a page’s or a route’s, keeps the app out of other sites’ frames and its types as said', async ({
	page,
	request,
}) => {
	for (const answer of [await page.goto('/'), await request.get('/api/account/marks')]) {
		const headers = answer?.headers() ?? {};
		expect(headers['content-security-policy']).toBe("frame-ancestors 'self'");
		expect(headers['x-content-type-options']).toBe('nosniff');
	}
});
