// The site's footer, which ends every page of the public site (the signed-in pages, like the
// editor, have none): its sign-off, and the mascot standing on its line.
import { SITE } from '@map/shared';
import { expect, type Page, test } from '@playwright/test';

/** A page of the public site, plain enough to watch the footer on. */
const SITE_PAGE = '/terms';

test('ends with a footer that signs the page off, its wordmark leading home', async ({ page }) => {
	await page.goto(SITE_PAGE);
	const footer = page.getByRole('contentinfo');
	await expect(footer).toContainText(`© ${new Date().getFullYear()} ${SITE.name}`);
	await expect(footer.getByRole('link', { name: SITE.name })).toHaveAttribute('href', '/');
});

test('leads to Help, which names each tool with its key and lists the editor’s keys', async ({
	page,
}) => {
	await page.goto(SITE_PAGE);
	await page.getByRole('contentinfo').getByRole('link', { name: 'Help', exact: true }).click();
	await expect(page).toHaveURL(/\/help$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();
	const tools = page.getByRole('region', { name: 'Tools', exact: true }).first();
	await expect(
		tools.getByText('Paint land. Close a shape, and it will be filled automatically.'),
	).toBeVisible();
	await expect(
		page.getByRole('region', { name: 'Changes' }).getByText('Undo', { exact: true }),
	).toBeVisible();
});

test('sends feedback to support from the form it opens', async ({ page }) => {
	await page.goto(SITE_PAGE);
	await page.getByRole('contentinfo').getByRole('button', { name: 'Feedback' }).click();
	const form = page.getByRole('dialog', { name: 'Feedback' });
	await form.getByLabel('Message').fill('More trees');
	await form.getByRole('button', { name: 'Send feedback' }).click();
	await expect(page.getByText('Feedback sent')).toBeVisible();
	await expect(form).toBeHidden();
});

/** Long enough for the mascot's flame to sway through a frame or two (it sways through four in 560 ms). */
const SWAY_WATCH_MS = 300;
const WATCHES = 4;

/** Which of the footer's mascot's frames shows now: About shows one of its own too. */
async function mascotFrame(page: Page): Promise<string | undefined> {
	return page
		.getByRole('contentinfo')
		.locator('[data-slot="mascot"]')
		.evaluate((svg) => {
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
	await page.goto(SITE_PAGE);
	const seen = new Set<string | undefined>();
	for (let watch = 0; watch < WATCHES; watch++) {
		seen.add(await mascotFrame(page));
		await page.waitForTimeout(SWAY_WATCH_MS / 2);
	}
	expect(seen.size).toBeGreaterThan(1);
});

test('keeps the mascot still where motion is unwanted', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto(SITE_PAGE);
	for (let watch = 0; watch < WATCHES; watch++) {
		expect(await mascotFrame(page)).toBe('0');
		await page.waitForTimeout(SWAY_WATCH_MS / 2);
	}
});
