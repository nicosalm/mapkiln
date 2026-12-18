// What a page shows first (PLAN D124): what it will go on showing, with nothing that arrives after
// it to change the picture. The pages are drawn in the browser, so a page's first frame is the
// first frame its script draws, but its theme is set before any script of the app runs.
import { expect, type Page, test } from '@playwright/test';

const MODE_KEY = 'mode-watcher-mode';
const APP_SCRIPTS = '**/_app/immutable/**/*.js';

declare global {
	interface Window {
		/** The bar's words in the first frame it is drawn in. */
		firstBar: Promise<string>;
	}
}

/** Notes what the bar says in the first frame it is drawn in: a frame shows what stands at its animation frame. */
const noteFirstBar = (page: Page) =>
	page.addInitScript(() => {
		window.firstBar = new Promise((resolve) => {
			const watch = new MutationObserver(() => {
				const bar = document.querySelector('header');
				if (!bar) return;
				watch.disconnect();
				requestAnimationFrame(() => resolve(bar.textContent ?? ''));
			});
			watch.observe(document, { childList: true, subtree: true });
		});
	});

test.describe('in the dark theme', () => {
	test.use({ colorScheme: 'dark' });

	// Regression: a page stood in the light theme until the app's script set the dark one, a white
	// frame on every load.
	test('a page is set in the system’s theme before any of the app’s script runs', async ({
		page,
	}) => {
		await page.route(APP_SCRIPTS, (route) => route.abort());
		await page.goto('/pricing', { waitUntil: 'domcontentloaded' });
		await expect(page.locator('html')).toHaveClass(/\bdark\b/);
		await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
	});
});

test('a page is set in the theme chosen in this browser before any of the app’s script runs', async ({
	page,
}) => {
	await page.addInitScript((key) => localStorage.setItem(key, 'dark'), MODE_KEY);
	await page.route(APP_SCRIPTS, (route) => route.abort());
	await page.goto('/', { waitUntil: 'domcontentloaded' });
	await expect(page.locator('html')).toHaveClass(/\bdark\b/);
});

// Regression: the bar showed only the theme, then Sign in once Supabase had answered, then Start
// drawing once this browser's worlds were read, each a step later than the page.
test('a visitor’s bar offers Start drawing from its first frame', async ({ page }) => {
	await noteFirstBar(page);
	await page.goto('/pricing');
	expect(await page.evaluate(() => window.firstBar)).toContain('Start drawing');
});
