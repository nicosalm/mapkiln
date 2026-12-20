// A world opened on a phone (PLAN D94): viewed by touch, with the bar kept to what viewing asks for.
import { expect, type Page, test } from '@playwright/test';
import { EDITOR_NEEDS } from '../../../lib/components/site/site';
import { makeWorld } from '../../../lib/testing/new-world';

const PHONE = { width: 390, height: 844 };
const PINCH_STEPS = 12;
const PINCH_SPREAD_PX = 6;
const PAN_STEPS = 10;
const PAN_STEP_PX = 12;

type TouchPoint = { x: number; y: number };

/** Puts real touches on the page, as a finger would, through the browser's own input. */
async function touches(page: Page) {
	const cdp = await page.context().newCDPSession(page);
	return (type: 'touchStart' | 'touchMove' | 'touchEnd', points: TouchPoint[]) =>
		cdp.send('Input.dispatchTouchEvent', {
			type,
			touchPoints: points.map((point, id) => ({ ...point, id })),
		});
}

/** The zoom the map shows, read from the zoom's own button (`3.2×, Fit world`). */
async function zoomOf(page: Page): Promise<number> {
	const label = await page.getByRole('button', { name: /×, / }).getAttribute('aria-label');
	return Number.parseFloat(label ?? '');
}

const stages = (page: Page) => page.getByLabel('Stage', { exact: true });
const keysButton = (page: Page) => page.getByRole('button', { name: 'Keyboard shortcuts' });

/** A starter continent made where the editor fits, then opened again on a phone. */
async function worldOnPhone(page: Page) {
	await page.goto('/worlds');
	await makeWorld(page, 'Generate a Starter continent');
	await expect(page).toHaveURL(/\/w\/[0-9a-f-]+$/);
	await expect(stages(page)).toBeVisible();
	await expect(keysButton(page)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Find' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Export' })).toBeVisible();
	const address = page.url();
	await page.evaluate(() => localStorage.clear());
	await page.setViewportSize(PHONE);
	await page.goto(address);
	const map = page.getByRole('application', { name: 'Map canvas' });
	await expect(map.locator('canvas')).toBeVisible();
	// The first map, which brings the land into view, has landed.
	await expect(map).toHaveAttribute(
		'data-scene-revision',
		(await map.getAttribute('data-revision')) ?? '',
	);
}

test.use({ hasTouch: true });

test('a world on a phone opens to view, its bar within the screen, and says why it is not edited there', async ({
	page,
}) => {
	await worldOnPhone(page);
	await expect(page.getByText(EDITOR_NEEDS)).toBeVisible();
	await expect(stages(page)).toHaveCount(0);
	await expect(page.getByRole('heading', { name: 'Outline' })).toHaveCount(0);
	await expect(keysButton(page)).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Find' })).toBeHidden();
	await expect(page.getByRole('button', { name: 'Export' })).toBeHidden();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);
	// Regression: the bar's other buttons left the world's name a letter or two.
	const name = page.getByRole('banner').getByRole('heading', { level: 1 });
	expect(await name.evaluate((heading) => heading.scrollWidth <= heading.clientWidth)).toBe(true);
});

test('a pinch zooms the map about the fingers, not the page, and a finger pans it', async ({
	page,
}) => {
	await worldOnPhone(page);
	const touch = await touches(page);
	const before = await zoomOf(page);
	const [left, right] = [160, 230];
	const y = PHONE.height / 2;
	await touch('touchStart', [
		{ x: left, y },
		{ x: right, y },
	]);
	for (let step = 1; step <= PINCH_STEPS; step++) {
		await touch('touchMove', [
			{ x: left - step * PINCH_SPREAD_PX, y },
			{ x: right + step * PINCH_SPREAD_PX, y },
		]);
	}
	await touch('touchEnd', []);
	const spread = (right - left + 2 * PINCH_STEPS * PINCH_SPREAD_PX) / (right - left);
	await expect.poll(() => zoomOf(page)).toBeCloseTo(before * spread, 0);
	expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(1);

	const canvas = page.getByRole('application', { name: 'Map canvas' }).locator('canvas');
	const drawn = await canvas.screenshot();
	await touch('touchStart', [{ x: PHONE.width / 2, y }]);
	for (let step = 1; step <= PAN_STEPS; step++) {
		await touch('touchMove', [{ x: PHONE.width / 2 - step * PAN_STEP_PX, y }]);
	}
	await touch('touchEnd', []);
	await expect.poll(async () => (await canvas.screenshot()).equals(drawn)).toBe(false);
	expect(await zoomOf(page)).toBeCloseTo(before * spread, 0);
});
