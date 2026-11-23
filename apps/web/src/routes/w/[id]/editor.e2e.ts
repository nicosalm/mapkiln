import { expect, type Page, test } from '@playwright/test';

const STROKE_STEPS = 20;
const STROKE_RADIUS_PX = 120;

async function newWorld(page: Page) {
	await page.goto('/');
	await page.getByRole('button', { name: 'New world' }).first().click();
	await expect(page).toHaveURL(/\/w\/[0-9a-f-]+$/);
	await expect(
		page.getByRole('application', { name: 'Map canvas' }).locator('canvas'),
	).toBeVisible();
}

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

test('draws land, keeps it across a reload, then undoes and redoes', async ({ page }) => {
	await newWorld(page);
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await expect(canvas).not.toHaveAttribute('data-scene-revision', '0');
	await expect(page.getByRole('status')).toHaveAttribute('data-save-state', 'saved');

	await page.reload();
	await expect(page.getByRole('application', { name: 'Map canvas' })).toHaveAttribute(
		'data-op-count',
		'1',
	);

	await drawLoop(page);
	await expect(canvas).toHaveAttribute('data-op-count', '2');
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(canvas).toHaveAttribute('data-op-count', '1');
	await expect(page.getByRole('button', { name: 'Redo' })).toBeEnabled();
	await page.keyboard.press('ControlOrMeta+Shift+z');
	await expect(canvas).toHaveAttribute('data-op-count', '2');
});

test('switches tools from the keyboard', async ({ page }) => {
	await newWorld(page);
	await page.keyboard.press('e');
	await expect(page.getByRole('radio', { name: 'Water' })).toHaveAttribute('aria-checked', 'true');
	await page.keyboard.press('b');
	await expect(page.getByRole('radio', { name: 'Land' })).toHaveAttribute('aria-checked', 'true');
});

test('renames, exports, imports and deletes worlds', async ({ page }) => {
	await newWorld(page);
	await drawLoop(page);
	await expect(page.getByRole('application', { name: 'Map canvas' })).toHaveAttribute(
		'data-op-count',
		'1',
	);
	await expect(page.getByRole('status')).toHaveAttribute('data-save-state', 'saved');
	await page.getByRole('link', { name: 'All worlds' }).click();

	const name = `Aldmere ${Date.now()}`;
	const card = page.getByRole('listitem').filter({ hasText: 'Untitled world' }).first();
	await card.getByRole('button', { name: /Options for/ }).click();
	await page.getByRole('menuitem', { name: 'Rename' }).click();
	await page.getByRole('textbox', { name: 'World name' }).fill(name);
	await page.getByRole('button', { name: 'Save' }).click();
	const renamed = page.getByRole('listitem').filter({ hasText: name });
	await expect(renamed).toBeVisible();
	await expect(renamed.getByText('No backup yet')).toBeVisible();

	await renamed.getByRole('button', { name: /Options for/ }).click();
	const downloading = page.waitForEvent('download');
	await page.getByRole('menuitem', { name: 'Export backup' }).click();
	const download = await downloading;
	expect(download.suggestedFilename()).toBe(`${name}.world`);
	await expect(renamed.getByText('Backed up just now')).toBeVisible();
	const file = await download.path();

	await page.getByLabel('Import a world file').setInputFiles(file);
	await expect(page.getByRole('listitem').filter({ hasText: name })).toHaveCount(2);

	await renamed
		.first()
		.getByRole('button', { name: /Options for/ })
		.click();
	await page.getByRole('menuitem', { name: 'Delete' }).click();
	await page.getByRole('button', { name: 'Delete' }).click();
	await expect(page.getByRole('listitem').filter({ hasText: name })).toHaveCount(1);

	await page.getByRole('listitem').filter({ hasText: name }).getByRole('link').click();
	await expect(page.getByRole('application', { name: 'Map canvas' })).toHaveAttribute(
		'data-op-count',
		'1',
	);
});

test('cycles the alignment grid and remembers it', async ({ page }) => {
	await newWorld(page);
	await page.getByRole('button', { name: 'Show dot grid' }).click();
	const grid = page.getByRole('button', { name: 'Show grid lines' });
	await expect(grid).toHaveAttribute('aria-pressed', 'true');
	await page.reload();
	await expect(page.getByRole('button', { name: 'Show grid lines' })).toBeVisible();
	await page.keyboard.press("ControlOrMeta+'");
	await page.keyboard.press("ControlOrMeta+'");
	await expect(page.getByRole('button', { name: 'Show dot grid' })).toHaveAttribute(
		'aria-pressed',
		'false',
	);
});

test('measures a distance and clears it with Escape', async ({ page }) => {
	await newWorld(page);
	await page.keyboard.press('m');
	const canvas = page.getByRole('application', { name: 'Map canvas' });
	const box = await canvas.boundingBox();
	if (!box) throw new Error('canvas not visible');
	await page.mouse.move(box.x + 200, box.y + 300);
	await page.mouse.down();
	await page.mouse.move(box.x + 500, box.y + 300, { steps: 5 });
	await page.mouse.up();
	await expect(page.getByText(/^Measured [\d,.]+ km$/)).toBeAttached();
	await page.keyboard.press('Escape');
	await expect(page.getByText(/^Measured/)).toHaveCount(0);
});
