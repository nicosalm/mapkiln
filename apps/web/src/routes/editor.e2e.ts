import { expect, type Page, test } from '@playwright/test';

const STROKE_STEPS = 20;
const STROKE_RADIUS_PX = 120;

async function drawLoop(page: Page) {
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	const cx = box.x + box.width / 2;
	const cy = box.y + box.height / 2;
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

test('draws land, then undoes and redoes it', async ({ page }) => {
	await page.goto('/');
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await expect(canvas.locator('canvas')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await expect(canvas).toHaveAttribute('data-scene-revision', '1');

	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(canvas).toHaveAttribute('data-op-count', '0');
	await expect(page.getByRole('button', { name: 'Redo' })).toBeEnabled();

	await page.keyboard.press('ControlOrMeta+Shift+z');
	await expect(canvas).toHaveAttribute('data-op-count', '1');
});

test('switches tools from the keyboard', async ({ page }) => {
	await page.goto('/');
	await expect(
		page.getByRole('application', { name: 'Map canvas' }).locator('canvas'),
	).toBeVisible();
	await page.keyboard.press('e');
	await expect(page.getByRole('radio', { name: 'Water' })).toHaveAttribute('aria-checked', 'true');
	await page.keyboard.press('b');
	await expect(page.getByRole('radio', { name: 'Land' })).toHaveAttribute('aria-checked', 'true');
});
