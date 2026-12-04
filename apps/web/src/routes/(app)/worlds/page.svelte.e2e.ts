import { SITE } from '@map/shared';
import { expect, type Page, test } from '@playwright/test';

test('is titled by the product’s name and described by its tagline, its header leading home', async ({
	page,
}) => {
	await page.goto('/worlds');
	await expect(page).toHaveTitle(`Your worlds · ${SITE.name}`);
	await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', SITE.tagline);
	await expect(page.getByRole('banner').getByRole('link', { name: SITE.name })).toBeVisible();
});

test('ends with a footer that signs the page off, its wordmark leading home', async ({ page }) => {
	await page.goto('/worlds');
	const footer = page.getByRole('contentinfo');
	await expect(footer).toContainText(`© ${new Date().getFullYear()} ${SITE.name}`);
	await expect(footer.getByRole('link', { name: SITE.name })).toHaveAttribute('href', '/');
});

/** Long enough for the mascot's flame to sway through a frame or two (it sways through four in 560 ms). */
const SWAY_WATCH_MS = 300;
const WATCHES = 4;

/** Which of the mascot's frames shows now. */
async function mascotFrame(page: Page): Promise<string | undefined> {
	return page.locator('[data-slot="mascot"]').evaluate((svg) => {
		const showing = (element: Element) => {
			const style = getComputedStyle(element);
			return style.visibility === 'visible' && Number(style.opacity) > 0;
		};
		return [...svg.querySelectorAll<SVGGElement>('[data-frame]')].find(
			(frame) => showing(frame) && showing(frame.parentElement as Element),
		)?.dataset.frame;
	});
}

test('has the mascot stand on the footer’s line, its flame swaying', async ({ page }) => {
	await page.goto('/worlds');
	const seen = new Set<string | undefined>();
	for (let watch = 0; watch < WATCHES; watch++) {
		seen.add(await mascotFrame(page));
		await page.waitForTimeout(SWAY_WATCH_MS / 2);
	}
	expect(seen.size).toBeGreaterThan(1);
});

test('keeps the mascot still where motion is unwanted', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/worlds');
	for (let watch = 0; watch < WATCHES; watch++) {
		expect(await mascotFrame(page)).toBe('0');
		await page.waitForTimeout(SWAY_WATCH_MS / 2);
	}
});

test('switches between light and dark themes', async ({ page }) => {
	await page.goto('/worlds');
	const html = page.locator('html');
	const toggle = page.getByRole('button', { name: 'Dark theme' });
	const account = page.getByRole('button', { name: 'Account', exact: true });
	// A guest has the bar's button; someone signed in chooses in the account menu.
	await expect(toggle.or(account)).toBeVisible();
	const choose = async (dark: boolean) => {
		if (await toggle.count()) {
			if ((await toggle.getAttribute('aria-pressed')) !== String(dark)) await toggle.click();
			await expect(toggle).toHaveAttribute('aria-pressed', String(dark));
		} else {
			await account.click();
			await page.getByRole('menuitemradio', { name: dark ? 'Dark' : 'Light' }).click();
			await page.keyboard.press('Escape');
		}
	};

	await choose(false);
	await expect(html).not.toHaveClass(/dark/);
	await choose(true);
	await expect(html).toHaveClass(/dark/);
	await choose(false);
	await expect(html).not.toHaveClass(/dark/);
});

test('lists two sets of worlds: your own, and those shared with you, which holds its place for now', async ({
	page,
}) => {
	await page.goto('/worlds');
	const own = page.getByRole('region', { name: 'Yours' });
	await expect(own.getByRole('button', { name: 'New world' }).first()).toBeVisible();
	const shared = page.getByRole('region', { name: 'Shared with you' });
	await expect(shared.getByRole('heading', { name: 'Shared with you' })).toBeVisible();
	await expect(shared).toContainText('Nothing is shared with you yet');
	// Sharing is not built yet: nothing there looks as if it could be pressed.
	await expect(shared.getByRole('button')).toHaveCount(0);
	await expect(shared.getByRole('link')).toHaveCount(0);
	const headings = await page.getByRole('heading').allTextContents();
	expect(headings.slice(0, 3)).toEqual(['Your worlds', 'Yours', 'Shared with you']);
});
