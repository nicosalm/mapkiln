// Version history against the local Supabase and the realtime Worker, so on demand only:
// `ACCOUNTS=1 pnpm --filter web test:e2e versions`. A version saved by name comes back over
// later edits as one change, which undo takes back, and the world as it stood is kept too.
import { expect, type Page, test } from '@playwright/test';
import { freshEmail, signIn } from '../../../lib/testing/accounts';
import { makeWorld } from '../../../lib/testing/new-world';

const STROKE_STEPS = 20;
const STROKE_RADIUS_PX = 90;
const WORLD_PATH = /\/w\/([0-9a-f-]+)$/;

test.skip(!process.env.ACCOUNTS, 'needs a local Supabase and the realtime Worker');

const canvasOf = (page: Page) => page.getByRole('application', { name: 'Map canvas' });

async function drawLoop(page: Page, offsetPx: number) {
	const box = await canvasOf(page).boundingBox();
	if (!box) throw new Error('canvas not visible');
	const [cx, cy] = [box.x + box.width / 2 + offsetPx, box.y + box.height / 2];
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

test('a version saved by name is restored over later edits as one change that undo takes back', async ({
	page,
}) => {
	await signIn(page, freshEmail('versions'));
	await makeWorld(page);
	await expect(page).toHaveURL(WORLD_PATH);
	const ops = canvasOf(page);
	await drawLoop(page, -STROKE_RADIUS_PX * 2);
	await expect(ops).toHaveAttribute('data-op-count', '1');
	await expect(page.locator('[data-save-state]')).toHaveText('Saved');

	await page.getByRole('button', { name: 'History', exact: true }).click();
	const panel = page.getByRole('complementary', { name: 'History' });
	await panel.getByRole('button', { name: 'Save version as...' }).click();
	await expect(panel.getByLabel('Version name')).toBeFocused();
	await page.keyboard.type('One loop');
	await page.keyboard.press('Enter');
	await expect(page.getByText('Version saved')).toBeVisible();
	const versions = panel.getByRole('list', { name: 'Versions' });
	await expect(versions.getByRole('button', { name: /One loop/ })).toBeVisible();

	await drawLoop(page, STROKE_RADIUS_PX * 2);
	await expect(ops).toHaveAttribute('data-op-count', '2');
	await expect(page.locator('[data-save-state]')).toHaveText('Saved');

	await versions.getByRole('button', { name: /One loop/ }).click();
	const read = page.waitForResponse(/\/versions\/[0-9a-f-]+$/);
	await panel.getByRole('button', { name: 'Restore this version' }).click();
	// Regression: a private world's version was cached for a year, where signing out cannot clear it.
	expect((await read).headers()['cache-control']).toBe('private, no-store');
	await expect(page.getByText('Version restored')).toBeVisible();
	await expect(ops).toHaveAttribute('data-op-count', '1');
	await expect(versions.getByRole('button', { name: /Before a restore/ })).toBeVisible();

	await page.keyboard.press('ControlOrMeta+z');
	await expect(ops).toHaveAttribute('data-op-count', '2');
});
