// The editor on the landing page (PLAN D136): painted on where a screen holds it, taken to the
// editor as a world of the visitor's own, and set in a page that the wheel still scrolls.
import { expect, type Page, test } from '@playwright/test';
import { withoutWebGL } from '../../lib/testing/without-webgl';

const LAPTOP = { width: 1440, height: 900 };
/** A stroke across the frame's open sea, in shares of the frame from its top left corner. */
const STROKE = { from: { x: 0.25, y: 0.78 }, to: { x: 0.45, y: 0.86 }, steps: 12 };
/** Places on the island as the page opens on it: open land in the northeast, and its largest town. */
const HEADLAND = { x: 0.7, y: 0.26 };
const LANTERNCOVE = { x: 0.535, y: 0.52 };
/** Round the half of the island that belongs to no realm. */
const EAST = [
	{ x: 0.52, y: 0.14 },
	{ x: 0.74, y: 0.14 },
	{ x: 0.77, y: 0.6 },
	{ x: 0.7, y: 0.78 },
	{ x: 0.52, y: 0.82 },
	{ x: 0.52, y: 0.14 },
];
const WHEEL_PX = 400;
/** The map's engine, which runs in a script of its own. */
const ENGINE_SCRIPT = /\/engine\.worker[^/]*\.js$/;

/** The landing page's editor, once it has opened: the still goes as it draws its own map. */
async function openedEditor(page: Page) {
	const frame = page.getByRole('figure').first();
	await expect(frame.locator('canvas')).toBeVisible();
	await expect(frame.locator('img')).toHaveCount(0);
	return frame;
}

async function openLanding(page: Page, waitUntil: 'load' | 'commit' = 'load') {
	await page.setViewportSize(LAPTOP);
	await page.goto('/', { waitUntil });
	return openedEditor(page);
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

test('a visitor settles the landing page’s island, joins it by road and founds a realm on it', async ({
	page,
}) => {
	const frame = await openLanding(page);
	const map = frame.getByRole('application', { name: 'Map canvas' });
	const box = await map.boundingBox();
	if (!box) throw new Error('The map has no box');
	const goTo = ({ x, y }: { x: number; y: number }, steps = 1) =>
		page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps });
	const draw = async (line: readonly { x: number; y: number }[]) => {
		const [start, ...rest] = line;
		if (!start) return;
		await goTo(start);
		await page.mouse.down();
		for (const point of rest) await goTo(point, STROKE.steps);
		await page.mouse.up();
	};
	const undo = frame.getByRole('button', { name: 'Undo' });

	await frame.getByRole('radio', { name: 'Settlement' }).click();
	await goTo(HEADLAND);
	// With Alt it stands exactly there, and not on the shore nearby.
	await page.keyboard.down('Alt');
	await page.mouse.down();
	await page.mouse.up();
	await page.keyboard.up('Alt');
	await expect(frame.getByRole('textbox', { name: 'Name this village' })).toBeFocused();
	await page.keyboard.type('Holt');
	await page.keyboard.press('Enter');
	await expect(undo).toBeEnabled();
	// Pointed at, it is told by name, and nothing leads to Details, which the page does not have.
	await goTo(HEADLAND);
	const note = frame.locator('[data-slot="point-cue"]');
	await expect(note).toContainText('Holt, village');
	await expect(note).not.toContainText('Details');

	await frame.getByRole('radio', { name: 'Route' }).click();
	await draw([HEADLAND, LANTERNCOVE]);

	await frame.getByRole('radio', { name: 'Realm' }).click();
	await draw(EAST);
	await expect(frame.getByRole('textbox', { name: 'Name this realm' })).toBeFocused();
	await page.keyboard.type('Kelmoor');
	await page.keyboard.press('Enter');
	await expect(frame.getByRole('textbox')).toHaveCount(0);

	await page.getByRole('button', { name: 'Open in the editor' }).click();
	await expect(page).toHaveURL(/\/w\/[0-9a-f-]+$/);
	// Named for what waits there too: nothing on the island is without a place.
	await page.getByRole('radio', { name: 'Places', exact: true }).click();
	for (const name of ['Holt', 'Kelmoor', 'Westreach'])
		await expect(page.getByRole('button', { name }).first()).toBeVisible();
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

// Regression: "Opening the editor" stood for good whenever the page was come back to.
test('the landing page’s editor opens again when the page is left and come back to by its links', async ({
	page,
}) => {
	await openLanding(page);
	const bar = page.getByRole('banner');
	for (let visit = 0; visit < 2; visit++) {
		await bar.locator('a[href="/pricing"]').click();
		await expect(page).toHaveURL(/\/pricing$/);
		await bar.locator('a[href="/"]').click();
		await openedEditor(page);
	}
});

// Regression: "Opening the editor" stood for good over controls that did nothing.
test('the landing page says that its editor could not be opened, and opens it once reloaded', async ({
	page,
}) => {
	await page.setViewportSize(LAPTOP);
	await page.route(ENGINE_SCRIPT, (route) => route.abort());
	await page.goto('/');
	const frame = page.getByRole('figure').first();
	await expect(frame.getByRole('alert')).toHaveText('Could not open the editor.');
	await page.unroute(ENGINE_SCRIPT);
	await frame.getByRole('button', { name: 'Reload the page' }).click();
	await openedEditor(page);
});

// Regression: the map was an open sea with a few marks on it, and nothing said why.
test('the landing page says that a browser without WebGL cannot draw the map, over a picture of it', async ({
	page,
}) => {
	await withoutWebGL(page);
	await page.setViewportSize(LAPTOP);
	await page.goto('/');
	const frame = page.getByRole('figure').first();
	await expect(frame.getByRole('alert')).toContainText('This browser cannot draw the map.');
	await expect(frame.locator('img')).toBeVisible();
	await expect(frame.locator('canvas')).toHaveCount(0);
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
