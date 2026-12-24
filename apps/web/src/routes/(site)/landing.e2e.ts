// The landing page's ways in (the editor where a screen can hold it, the gallery on a phone;
// PLAN D94), and what a page of the site asks for with its first answer.
import { expect, test } from '@playwright/test';

const PHONE = { width: 390, height: 844 };
/** Kiln Sans in the weights of a page's text, of the interface's buttons and links, and of its headings. */
const FIRST_PAINT_FACES = 3;
/**
 * How much of the window may move when a page's face arrives after the page: a line of a
 * paragraph breaking elsewhere, not the page's headings and sections moving up, which was 0.16.
 */
const FACE_ARRIVAL_SHIFT_MAX = 0.02;

test('on a phone the landing page leads to the gallery and offers no world to start', async ({
	page,
}) => {
	await page.setViewportSize(PHONE);
	await page.goto('/');
	const main = page.getByRole('main');
	await expect(main.getByRole('button', { name: 'Start drawing' })).toHaveCount(0);
	// Regression: a phone was told the editor needs a larger screen, which says nothing to someone who has never seen it.
	await expect(main.getByText(/larger screen/)).toHaveCount(0);
	await main.getByRole('link', { name: 'Browse the gallery' }).first().click();
	await expect(page).toHaveURL(/\/gallery$/);
});

// Regression: Pricing's free plan offered Start drawing on a phone, where a world is only viewed,
// and then nothing at all, leaving the free plan without a way in.
test('on a phone Pricing sells Supporter, offers no world to start, and signs up for the free plan', async ({
	page,
}) => {
	await page.setViewportSize(PHONE);
	await page.goto('/pricing');
	const main = page.getByRole('main');
	await expect(main.getByRole('link', { name: 'Subscribe for $29.99/year' })).toBeVisible();
	await expect(main.getByRole('link', { name: 'Subscribe for $2.99/month' })).toBeVisible();
	await expect(main.getByRole('button', { name: 'Start drawing' })).toBeHidden();
	await expect(main.getByText(/larger screen/)).toHaveCount(0);
	await main.getByRole('link', { name: 'Sign up' }).first().click();
	await expect(page).toHaveURL(/\/sign-in/);
});

test('on a larger screen Pricing starts a world from the free plan, not a sign-up', async ({
	page,
}) => {
	await page.goto('/pricing');
	const main = page.getByRole('main');
	await expect(main.getByRole('button', { name: 'Start drawing' })).toBeVisible();
	await expect(main.locator('a[href="/sign-in"]', { hasText: 'Sign up' }).first()).toBeHidden();
});

// Regression: a page of the site was drawn in a fallback face, and its text moved when Kiln Sans
// came. The interface is set in Kiln Sans too (PLAN D108), so a page of the app asks as well.
test('a page asks for the faces its first paint is set in, a page of the app as much as one of the site', async ({
	request,
}) => {
	for (const path of ['/pricing', '/worlds']) {
		const answer = await (await request.get(path)).text();
		expect(answer.match(/rel="preload" as="font"/g), path).toHaveLength(FIRST_PAINT_FACES);
		expect(answer, path).toContain('KilnSans-Medium');
		expect(answer, path).not.toContain('KilnSans-Italic');
	}
});

// Regression: until Kiln Sans had loaded, a page's text was set in the browser's own face, wider
// and taller in the line, and everything under it moved when Kiln Sans came: wherever the face
// came after the page, as on every cold load of the dev server.
test('a page’s text keeps its place when its face arrives after the page', async ({ page }) => {
	let release: () => void = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(/KilnSans-[A-Za-z]+\.[\w-]*\.?woff2/, async (route) => {
		await held;
		await route.continue();
	});
	await page.addInitScript(() => {
		const moved = { total: 0 };
		(window as unknown as { moved: typeof moved }).moved = moved;
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries() as (PerformanceEntry & { value: number })[]) {
				moved.total += entry.value;
			}
		}).observe({ type: 'layout-shift', buffered: true });
	});
	// The built app asks for the face with the page, and the page is not done loading while that
	// is out: it is waited for by what it shows.
	await page.goto('/pricing', { waitUntil: 'commit' });
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	expect(await page.evaluate(() => document.fonts.check('1rem "Kiln Sans"'))).toBe(false);
	release();
	await expect.poll(() => page.evaluate(() => document.fonts.check('1rem "Kiln Sans"'))).toBe(true);
	// The page is laid out again in the frame after the face is in hand.
	await page.evaluate(
		() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
	);
	const moved = await page.evaluate(
		() => (window as unknown as { moved: { total: number } }).moved.total,
	);
	expect(moved).toBeLessThan(FACE_ARRIVAL_SHIFT_MAX);
});
