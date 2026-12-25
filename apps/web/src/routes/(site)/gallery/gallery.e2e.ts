// The gallery (PLAN D86) against the local Supabase and the realtime Worker, on demand:
// `ACCOUNTS=1 pnpm --filter web test:e2e gallery`. The first part of M6b's exit check: a world
// listed in one browser shows in the gallery to a signed-out visitor, takes one upvote from
// another account, and counts it in its owner's karma. Its card is drawn by the realtime Worker
// through Browser Run, which `wrangler dev` runs with the Chrome on this machine (D101).
import { expect, type Page, test } from '@playwright/test';
import { ageAccount, freshEmail, signIn } from '../../../lib/testing/accounts';
import { makeWorld } from '../../../lib/testing/new-world';
import { stillStands } from '../../../lib/testing/revalidated';

const WORLD_PATH = /\/w\/([0-9a-f-]+)$/;
const STROKE_STEPS = 20;
const STROKE_RADIUS_PX = 120;
const WORLD_NAME = 'Untitled world';
/** Browser Run opening the render page, the world derived and drawn, the card kept. */
const CARD_WAIT_MS = 90_000;
/** One look at the gallery for the card's picture, before the page is loaded again. */
const LOOK_MS = 5_000;
const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 720 };

test.skip(!process.env.ACCOUNTS, 'needs a local Supabase and the realtime Worker');

const canvasOf = (page: Page) => page.getByRole('application', { name: 'Map canvas' });

/** An island, for the card to show. */
async function drawLoop(page: Page) {
	const box = await canvasOf(page).boundingBox();
	if (!box) throw new Error('canvas not visible');
	const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
	await page.mouse.move(cx + STROKE_RADIUS_PX, cy);
	await page.mouse.down();
	for (let i = 1; i <= STROKE_STEPS; i++) {
		const angle = (i / STROKE_STEPS) * Math.PI * 2;
		await page.mouse.move(
			cx + Math.cos(angle) * STROKE_RADIUS_PX,
			cy + Math.sin(angle) * STROKE_RADIUS_PX,
		);
	}
	await page.mouse.up();
}

/** The world's card among the newest in the gallery, found by where it leads. */
function cardOf(page: Page, worldId: string) {
	return page
		.getByRole('list', { name: 'Listed worlds' })
		.getByRole('listitem')
		.filter({ has: page.locator(`a[href="/w/${worldId}"]`) });
}

test('a world listed in one browser shows to a signed-out visitor, takes a vote from another account and counts in its owner’s karma', async ({
	page,
	browser,
}) => {
	const ownerName = `Lister ${crypto.randomUUID().slice(0, 8)}`;
	const ownerEmail = freshEmail('lister');
	await signIn(page, ownerEmail);
	await ageAccount(ownerEmail);
	await page.reload();
	await makeWorld(page);
	await expect(page).toHaveURL(WORLD_PATH);
	const worldId = WORLD_PATH.exec(page.url())?.[1] ?? '';
	await drawLoop(page);
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', '1');
	await expect(page.locator('[data-save-state]')).toHaveText('Saved');
	await page.getByRole('button', { name: 'Share' }).click();
	await page.getByRole('radio', { name: 'Gallery' }).click();
	const listing = page.getByRole('form', { name: 'List in the gallery' });
	await listing.getByLabel('Your display name').fill(ownerName);
	await listing.getByLabel('Description').fill('Islands in a cold sea.');
	await listing.getByRole('button', { name: 'List in gallery' }).click();
	await expect(page.getByLabel('World link')).toHaveValue(new RegExp(`/w/${worldId}$`));

	const visitor = await (await browser.newContext()).newPage();
	const card = cardOf(visitor, worldId);
	await expect(async () => {
		await visitor.goto('/gallery');
		const picture = card.locator('img');
		await expect(picture).toBeVisible({ timeout: LOOK_MS });
		const width = await picture.evaluate((image: HTMLImageElement) =>
			image.decode().then(() => image.naturalWidth),
		);
		expect(width).toBeGreaterThan(0);
	}).toPass({ timeout: CARD_WAIT_MS });
	// Regression: a day on, a browser was sent every card it already had.
	const address = (await card.locator('img').getAttribute('src')) ?? '';
	expect(await stillStands(visitor.request, address)).toBe(true);
	await expect(card).toContainText(ownerName);
	await expect(card).toContainText('Islands in a cold sea.');
	await expect(card.getByRole('link', { name: `Vote for ${WORLD_NAME}` })).toContainText('0');
	// Regression: on a phone a card stood wider than the page, its vote cut off at the edge.
	await visitor.setViewportSize(PHONE);
	const cardBox = await card.boundingBox();
	expect(cardBox?.x).toBeGreaterThanOrEqual(0);
	expect((cardBox?.x ?? 0) + (cardBox?.width ?? PHONE.width)).toBeLessThanOrEqual(PHONE.width);
	await visitor.setViewportSize(LAPTOP);
	await card.getByRole('link', { name: WORLD_NAME, exact: true }).click();
	await expect(visitor).toHaveURL(new RegExp(`/w/${worldId}$`));
	await expect(canvasOf(visitor)).toHaveAttribute('data-op-count', '1');
	await expect(visitor.getByRole('radio', { name: /^Terrain/ })).toHaveCount(0);
	await expect(visitor.getByRole('button', { name: 'Share' })).toHaveCount(0);
	// Opened from the gallery, the bar leads back to the gallery's page it came from.
	await expect(visitor.getByRole('link', { name: 'Worlds gallery' })).toHaveAttribute(
		'href',
		'/gallery',
	);

	const voter = await (await browser.newContext()).newPage();
	const voterEmail = freshEmail('voter');
	await signIn(voter, voterEmail, '/gallery');
	await ageAccount(voterEmail);
	await voter.reload();
	const vote = cardOf(voter, worldId).getByRole('button', { name: `Vote for ${WORLD_NAME}` });
	await vote.click();
	await expect(vote).toHaveAttribute('aria-pressed', 'true');
	await expect(vote).toContainText('1');
	await voter.reload();
	await expect(vote).toHaveAttribute('aria-pressed', 'true');

	await page.getByRole('button', { name: 'Close' }).click();
	await page.getByRole('button', { name: 'Account', exact: true }).click();
	await expect(page.getByText('1 karma')).toBeVisible();
});
