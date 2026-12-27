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
		/** The addresses of the pictures the page has shown, those since taken away among them. */
		picturesShown: Set<string>;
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
	await page.goto('/help');
	expect(await page.evaluate(() => window.firstBar)).toContain('Start drawing');
	await expect(
		page.getByRole('banner').getByRole('button', { name: 'Start drawing' }),
	).toBeVisible();
});

// Regression: a page drawn from an answer of the server asked for it only once its script had
// come. Asked for twice, the address the page's head names is no longer the one the script reads.
test('the gallery and a profile ask for their data along with the page, and once', async ({
	page,
}) => {
	for (const path of ['/gallery', '/gallery?order=score', '/u/no-one-here']) {
		await page.goto(path);
		await expect(page.getByRole('heading', { level: 1 }), path).toBeVisible();
		const askedBy = await page.evaluate(() =>
			performance
				.getEntriesByType('resource')
				.filter(({ name }) => name.includes('/__data.json'))
				.map((entry) => (entry as PerformanceResourceTiming).initiatorType),
		);
		expect(askedBy, path).toEqual(['link']);
	}
});

const SCREENS = {
	laptop: { width: 1280, height: 800 },
	phone: { width: 390, height: 844 },
};

// Regression: the first screen's picture was asked for once the page's script had come, and its
// frame stood empty until then; beside it came a large picture that no band had shown for days.
for (const [screen, viewport] of Object.entries(SCREENS)) {
	test(`on a ${screen} the landing page asks for its first picture along with itself, and for none it does not show`, async ({
		page,
	}) => {
		await page.setViewportSize(viewport);
		await page.addInitScript(() => {
			window.picturesShown = new Set();
			const note = ({ target }: Event) => {
				if (target instanceof HTMLImageElement) window.picturesShown.add(target.currentSrc);
			};
			document.addEventListener('load', note, { capture: true });
		});
		await page.goto('/');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		const pictures = () =>
			page.evaluate(() => {
				for (const { poster } of document.querySelectorAll('video'))
					window.picturesShown.add(poster);
				const read = performance
					.getEntriesByType('resource')
					.filter(({ name }) => name.endsWith('.webp')) as PerformanceResourceTiming[];
				return {
					withThePage: read.filter(({ initiatorType }) => initiatorType === 'link').length,
					unseen: read.map(({ name }) => name).filter((name) => !window.picturesShown.has(name)),
				};
			});
		await expect.poll(pictures).toEqual({ withThePage: 1, unseen: [] });
	});
}
