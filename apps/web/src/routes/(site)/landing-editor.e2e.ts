// The editor on the landing page (PLAN D136): painted on where a screen holds it, taken to the
// editor as a world of the visitor's own, and set in a page that the wheel still scrolls.
import { expect, type Page, test } from '@playwright/test';

const LAPTOP = { width: 1440, height: 900 };
/** A stroke across the frame's open sea, in shares of the frame from its top left corner. */
const STROKE = { from: { x: 0.25, y: 0.78 }, to: { x: 0.45, y: 0.86 }, steps: 12 };
const WHEEL_PX = 400;

async function openLanding(page: Page, waitUntil: 'load' | 'commit' = 'load') {
	await page.setViewportSize(LAPTOP);
	await page.goto('/', { waitUntil });
	const frame = page.getByRole('figure').first();
	// The still goes once the editor has drawn its own map.
	await expect(frame.locator('canvas')).toBeVisible();
	await expect(frame.locator('img')).toHaveCount(0);
	return frame;
}

test('a visitor paints on the landing page’s map and takes the world to the editor', async ({
	page,
}) => {
	const frame = await openLanding(page);
	// Regression: the live map read as a picture or a recording until someone tried it.
	await expect(frame.getByText('Try it out yourself!', { exact: true })).toBeVisible();
	const undo = frame.getByRole('button', { name: 'Undo' });
	await expect(undo).toBeDisabled();
	const box = await frame.getByRole('application', { name: 'Map canvas' }).boundingBox();
	if (!box) throw new Error('The map has no box');
	const at = ({ x, y }: { x: number; y: number }) =>
		[box.x + box.width * x, box.y + box.height * y] as const;
	await page.mouse.move(...at(STROKE.from));
	await page.mouse.down();
	await page.mouse.move(...at(STROKE.to), { steps: STROKE.steps });
	await page.mouse.up();
	await expect(undo).toBeEnabled();

	await page.getByRole('button', { name: 'Open in the editor' }).click();
	await expect(page).toHaveURL(/\/w\/[0-9a-f-]+$/);
	await expect(page.getByRole('application', { name: 'Map canvas' })).toBeVisible();
});

test('the wheel over the landing page’s map scrolls the page, and zooms the map once it is pressed on', async ({
	page,
}) => {
	const frame = await openLanding(page);
	const box = await frame.boundingBox();
	if (!box) throw new Error('The map has no box');
	const zoom = frame.getByText(/^\d+\.\d×$/);
	const opening = await zoom.textContent();
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.wheel(0, WHEEL_PX);
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
	await expect(zoom).toHaveText(opening ?? '');

	await page.evaluate(() => window.scrollTo(0, 0));
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.wheel(0, -WHEEL_PX);
	await expect(zoom).not.toHaveText(opening ?? '');
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

// Regression: the editor waited for the window to load, which waits for the analytics script, so
// "Opening the editor" stood for as long as that server took to answer.
test('the landing page’s editor opens though the analytics server never answers', async ({
	page,
}) => {
	await page.route('https://stats.mapkiln.com/**', () => {});
	await openLanding(page, 'commit');
});

test('the landing page’s editor opens though its still cannot be read', async ({ page }) => {
	await page.route(/\/hero-(light|dark)\.[^/]+\.webp$/, (route) => route.abort());
	await openLanding(page);
});
