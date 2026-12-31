// What a world's page fetches on the way to its first map, and in what order: nothing that could
// have been on its way already waits for something else.
import { expect, test } from '@playwright/test';
import { makeWorld } from '../../../lib/testing/new-world';
import { withoutWebGL } from '../../../lib/testing/without-webgl';

const ENGINE = /\/engine\.worker/;
/** A face the map is set in, by its name before the build's own mark. */
const MAP_FACE = /\/(Kiln[A-Za-z]+-[A-Za-z]+)[.-][^/]+\.ttf$/;

// Regression: the engine's worker was made once the world had been looked up and read, and only
// then fetched its script and the map's faces.
test('the engine starts with the page, while the world is still being looked up', async ({
	page,
}) => {
	const started = page.waitForRequest(ENGINE);
	await page.goto(`/w/${crypto.randomUUID()}`);
	await started;
});

// Regression: the page and the engine's worker read the same faces from two addresses, so every
// first map waited for each of them twice.
// Regression: the world was an open sea with a few marks on it, and nothing said why.
test('a browser without WebGL says that it cannot draw the map, and that the world is kept', async ({
	page,
}) => {
	await withoutWebGL(page);
	await page.goto('/worlds');
	await makeWorld(page);
	await expect(page.getByRole('alert')).toContainText('This browser cannot draw the map.');
	await expect(page.getByRole('alert')).toContainText('Your world is kept.');
	await expect(page.locator('[data-slot="loading-bar"]')).toHaveCount(0);
});

// Regression: "Opening the world" stood for as long as the page was left open.
test('a world whose engine does not load says that it could not be opened', async ({ page }) => {
	await page.route(ENGINE, (route) => route.abort());
	await page.goto('/worlds');
	await makeWorld(page);
	await expect(
		page.getByText('Could not open this world. Reload the page to try again.'),
	).toBeVisible();
	await expect(page.getByRole('link', { name: 'Go to your worlds' })).toBeVisible();
	await expect(page.locator('[data-slot="loading-bar"]')).toHaveCount(0);
});

test('a face the map is set in has one address, for the page and the engine alike', async ({
	page,
}) => {
	const addresses = new Map<string, Set<string>>();
	page.on('request', (request) => {
		const { pathname } = new URL(request.url());
		const name = MAP_FACE.exec(pathname)?.[1];
		if (name) addresses.set(name, (addresses.get(name) ?? new Set()).add(pathname));
	});
	await page.goto('/worlds');
	await makeWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await expect(canvas).not.toHaveAttribute('data-scene-revision', '0');
	expect(addresses.size).toBeGreaterThan(0);
	for (const [name, at] of addresses) expect([...at], name).toHaveLength(1);
});
