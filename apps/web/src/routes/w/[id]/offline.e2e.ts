// What the editor fetches ahead for the rest of the session to work without a connection
// (`offline.ts`): about half a megabyte, which must not come before the map someone waits for.
import { expect, type Page, test } from '@playwright/test';
import { makeWorld } from '../../../lib/testing/new-world';

const PHONE = { width: 390, height: 844 };
/** The export worker's code and the pieces' pictures, which nothing on a new world's map asks for. */
const FOR_LATER = /export\.worker|\/pieces\./;
/** Long after an open map leaves the page idle. */
const SETTLED_MS = 1_500;
/** The engine's script held back, as a slow line does, so what comes before the map comes well before it. */
const ENGINE_LATE_MS = 500;
/** The page's own note of the map comes up to a frame after it. */
const FRAME_MS = 50;

declare global {
	interface Window {
		/** When the map appeared, in the page's own time. */
		mapAt?: number;
	}
}

const canvasOf = (page: Page) => page.getByRole('application', { name: 'Map canvas' });

const noteMap = (page: Page) =>
	page.addInitScript(() => {
		const look = () => {
			const canvas = document.querySelector('[aria-label="Map canvas"] > canvas');
			if (canvas && getComputedStyle(canvas).visibility === 'visible')
				window.mapAt = performance.now();
			else requestAnimationFrame(look);
		};
		look();
	});

const fetchedForLater = (page: Page) =>
	page.evaluate(
		(files) =>
			performance
				.getEntriesByType('resource')
				.filter(({ name }) => new RegExp(files).test(name))
				.map(({ startTime }) => startTime),
		FOR_LATER.source,
	);

// Regression: it was fetched as soon as the page was idle, which on a slow line is while the
// engine's own files are still on their way: a visitor's first map came 1.7 s later for it.
test('what an export needs is fetched ahead once the map has appeared, and not before', async ({
	page,
}) => {
	await page.goto('/worlds');
	await makeWorld(page);
	await expect(canvasOf(page)).toBeVisible();
	await noteMap(page);
	await page.route(/engine\.worker/, async (route) => {
		await new Promise((resolve) => setTimeout(resolve, ENGINE_LATE_MS));
		await route.continue();
	});
	await page.reload();
	await expect.poll(async () => (await fetchedForLater(page)).length).toBeGreaterThan(0);
	const mapAt = (await page.evaluate(() => window.mapAt)) ?? Number.POSITIVE_INFINITY;
	expect(Math.min(...(await fetchedForLater(page)))).toBeGreaterThan(mapAt - FRAME_MS);
});

test('a phone, which cannot export, fetches none of it', async ({ page }) => {
	await page.goto('/worlds');
	await makeWorld(page);
	await expect(canvasOf(page)).toBeVisible();
	await page.setViewportSize(PHONE);
	await noteMap(page);
	await page.reload();
	await page.waitForFunction(() => window.mapAt !== undefined);
	await page.waitForTimeout(SETTLED_MS);
	expect(await fetchedForLater(page)).toEqual([]);
});
