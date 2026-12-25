// How a page under the site's bar scrolls (PLAN D115): with the window, as any page of the web
// does. The window here has the scroll bar a mouse brings on a Mac and every browser has on
// Windows, since what that bar takes of the window's width is what moved things.
import { expect, type Page, test } from '@playwright/test';

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

/** Somewhere over the page's body, for the wheel to turn over. */
const OVER_PAGE = { x: 700, y: 500 };
/** Far enough down the landing page that its heading is out of sight. */
const WHEELED_PX = 1_500;

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const leftOf = async (page: Page, name: string) =>
	(await page.getByRole('banner').getByRole('link', { name }).boundingBox())?.x;

// Regression: a page scrolled inside a frame of its own, whose scroll bar came and went with the
// page's length, and the bar and the page's column moved aside with it. On Pricing two labels
// kept for screen readers lay outside that frame, so the window scrolled as well, with a second
// scroll bar beside the first.
test('the bar and a page’s heading stand in one place, on a page long enough to scroll and one that is not', async ({
	page,
}) => {
	await page.goto('/worlds');
	await expect(heading(page)).toBeVisible();
	const short = {
		link: await leftOf(page, 'Pricing'),
		heading: (await heading(page).boundingBox())?.x,
	};
	await page.goto('/pricing');
	await expect(heading(page)).toBeVisible();
	expect(await leftOf(page, 'Pricing')).toBe(short.link);
	expect((await heading(page).boundingBox())?.x).toBe(short.heading);
});

// Regression: the frame kept its place while the page in it changed, so a page opened as far
// down as the one before it had been left.
test('a page opens at its top wherever the last was left, and Back returns to where that was', async ({
	page,
}) => {
	await page.goto('/');
	await expect(heading(page)).toBeInViewport();
	await page.mouse.move(OVER_PAGE.x, OVER_PAGE.y);
	await page.mouse.wheel(0, WHEELED_PX);
	await expect(heading(page)).not.toBeInViewport();
	await page.getByRole('banner').getByRole('link', { name: 'Pricing' }).click();
	await expect(page).toHaveURL(/\/pricing$/);
	await expect(heading(page)).toBeInViewport();
	await page.goBack();
	await expect(page).toHaveURL(/\/$/);
	await expect(heading(page)).not.toBeInViewport();
});

/** A row of favorites, as the landing page's server gives them. */
const FAVORITES = Array.from({ length: 4 }, (_, at) => ({
	card: {
		id: `00000000-0000-4000-8000-00000000000${at}`,
		name: `World ${at}`,
		listedAtMs: 0,
		votes: at,
		owner: { id: 'u1', name: 'Ada' },
		voted: false,
		member: false,
	},
}));

// The landing page is drawn without waiting for its favorites, which stand above its last bands.
test('Back returns to where one was below the favorites, though they are read again', async ({
	page,
}) => {
	await page.route('**/api/gallery/favorites', (route) =>
		route.fulfill({ json: { favorites: FAVORITES } }),
	);
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'Community favorites' })).toBeVisible();
	const plans = page.getByRole('heading', { name: 'MapKiln is free to use.' });
	await plans.scrollIntoViewIfNeeded();
	const leftAt = await page.evaluate(() => window.scrollY);
	const topOfPlans = (await plans.boundingBox())?.y;
	await page.getByRole('banner').getByRole('link', { name: 'Pricing' }).click();
	await expect(page).toHaveURL(/\/pricing$/);
	await page.goBack();
	await expect(plans).toBeInViewport();
	expect(await page.evaluate(() => window.scrollY)).toBe(leftAt);
	expect((await plans.boundingBox())?.y).toBe(topOfPlans);
});
