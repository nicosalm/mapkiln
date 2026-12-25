// Exporting the map from the editor (PLAN §5, Export): an image of the size chosen and an SVG
// document, each of the land with clear water round it, downloaded under the world's name.
import { readFile, writeFile } from 'node:fs/promises';
import { createSession, createWorldDoc, exportWorldFile, paintStroke, placePoint } from '@map/doc';
import { archipelagoSettlements, archipelagoWorld } from '@map/engine/fixtures';
import { expect, type Page, test } from '@playwright/test';
import { freshEmail, grantTier, signIn } from '../../../lib/testing/accounts';
import { makeWorld } from '../../../lib/testing/new-world';
import { NEW_WORLD_INIT } from '../../../lib/worlds/worlds';

const NAME = 'Exported isles';
const PNG_WIDTH_AT = 16;
const PNG_HEIGHT_AT = 20;
const TWO_K_PX = 2048;

/** The archipelago's land, relief and cover with its settlements, as a world file. */
function archipelagoFile(): Uint8Array {
	const doc = createWorldDoc(NEW_WORLD_INIT);
	const session = createSession(doc, 'export');
	const { surface, relief, cover } = archipelagoWorld();
	for (const op of surface)
		paintStroke(session, { ...op, target: { layer: 'surface', value: op.value }, now: 0 });
	for (const op of relief)
		paintStroke(session, { ...op, target: { layer: 'relief', value: op.value }, now: 0 });
	for (const op of cover)
		paintStroke(session, { ...op, target: { layer: 'cover', value: op.value }, now: 0 });
	for (const [index, { id, kind, classId, x, y, anchor }] of archipelagoSettlements().entries()) {
		placePoint(session, {
			entityId: id,
			featureId: `f_${index}`,
			kind,
			classId,
			name: `Place ${index + 1}`,
			at: { x, y },
			...(anchor ? { anchor } : {}),
		});
	}
	return exportWorldFile(doc, NAME, 0);
}

/** A plan that holds no export back. */
const EVERY_EXPORT = {
	maxWorlds: 3,
	maxEditors: 2,
	historyDays: 7,
	exportPngPx: null,
	features: ['exportSvg'],
};

/**
 * Answers for the free tier with a plan that holds nothing back, where the build has accounts:
 * what a plan allows has its own tests below, and this one is of the exports themselves.
 */
async function withEveryExport(page: Page) {
	await page.route('**/rest/v1/rpc/free_entitlements', (route) =>
		route.fulfill({ json: EVERY_EXPORT }),
	);
}

/** The bar's Export menu, apart from the Export button of a dialog still closing. */
const exportMenuOf = (page: Page) =>
	page.getByRole('banner').getByRole('button', { name: 'Export', exact: true });

test('exports the map as an image of the size chosen and as an SVG document', async ({
	page,
}, testInfo) => {
	test.setTimeout(240_000);
	await withEveryExport(page);
	const file = testInfo.outputPath('isles.world');
	await writeFile(file, archipelagoFile());
	await page.goto('/worlds');
	await page.getByLabel('Import a world file').setInputFiles(file);
	await page.getByRole('listitem').filter({ hasText: NAME }).getByRole('link').click();
	await expect(page.getByText('Opening the world')).toHaveCount(0, { timeout: 120_000 });

	const exportMenu = page.getByRole('button', { name: 'Export', exact: true });
	await exportMenu.click();
	await page.getByRole('menuitem', { name: 'Export image...' }).click();
	const dialog = page.getByRole('dialog', { name: 'Export image' });
	await dialog.getByRole('radio', { name: '2K' }).click();
	// The picture has the shape of the land.
	const size = dialog.getByText(new RegExp(`^${TWO_K_PX} × \\d+ px$`));
	const [width, height] = (await size.textContent())?.match(/\d+/g)?.map(Number) ?? [];
	let downloading = page.waitForEvent('download', { timeout: 120_000 });
	await dialog.getByRole('button', { name: 'Export' }).click();
	const image = await downloading;
	expect(image.suggestedFilename()).toBe(`${NAME}.png`);
	const png = new DataView((await readFile(await image.path())).buffer);
	expect([png.getUint32(PNG_WIDTH_AT), png.getUint32(PNG_HEIGHT_AT)]).toEqual([width, height]);
	await expect(dialog).toBeHidden();

	await exportMenu.click();
	await page.getByRole('menuitem', { name: 'Export SVG...' }).click();
	downloading = page.waitForEvent('download', { timeout: 120_000 });
	await page
		.getByRole('dialog', { name: 'Export SVG' })
		.getByRole('button', { name: 'Export' })
		.click();
	const vector = await downloading;
	expect(vector.suggestedFilename()).toBe(`${NAME}.svg`);
	const svg = await readFile(await vector.path(), 'utf8');
	expect(svg.startsWith('<svg')).toBe(true);
	expect(svg).toContain('data:image/png;base64,');
	expect(svg).toContain('data-id="marks"');
});

test('a guest’s own world is exported as the free tier allows: no image past 4K, and no SVG', async ({
	page,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	await page.goto('/worlds');
	await makeWorld(page);
	await expect(
		page.getByRole('application', { name: 'Map canvas' }).locator('canvas'),
	).toBeVisible();

	await exportMenuOf(page).click();
	await page.getByRole('menuitem', { name: 'Export image...' }).click();
	const image = page.getByRole('dialog', { name: 'Export image' });
	const eightK = image.getByRole('radio', { name: '8K' });
	await expect(eightK).toHaveAttribute('aria-disabled', 'true');
	// The dialog itself says why, where a touch screen would open no tooltip.
	await expect(eightK).toHaveAccessibleDescription(/^8K comes with Supporter\./);
	await expect(image.getByText('8K comes with Supporter.')).toBeVisible();
	await eightK.click({ force: true });
	await expect(image.getByRole('radio', { name: '4K' })).toBeChecked();
	await image.getByRole('button', { name: 'Cancel' }).click();
	await expect(image).toBeHidden();

	await exportMenuOf(page).click();
	await page.getByRole('menuitem', { name: 'Export SVG...' }).click();
	const vector = page.getByRole('dialog', { name: 'Export SVG' });
	await expect(vector).toContainText('SVG export comes with Supporter.');
	await expect(vector.getByRole('link', { name: 'See pricing' })).toHaveAttribute(
		'href',
		'/pricing',
	);
	await expect(vector.getByRole('button', { name: 'Export' })).toBeDisabled();
});

test('a world whose owner holds a plan is exported as that plan allows: at 8K, and as SVG', async ({
	page,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	test.setTimeout(240_000);
	const email = freshEmail('exports');
	await signIn(page, email);
	await grantTier(email, 'supporter');
	await makeWorld(page);
	await expect(page.locator('[data-save-state]')).toHaveText('Saved');

	await exportMenuOf(page).click();
	await page.getByRole('menuitem', { name: 'Export image...' }).click();
	const image = page.getByRole('dialog', { name: 'Export image' });
	await expect(image.getByRole('radio', { name: '8K' })).not.toHaveAttribute('aria-disabled');
	await image.getByRole('button', { name: 'Cancel' }).click();
	await expect(image).toBeHidden();

	await exportMenuOf(page).click();
	await page.getByRole('menuitem', { name: 'Export SVG...' }).click();
	const downloading = page.waitForEvent('download', { timeout: 120_000 });
	await page
		.getByRole('dialog', { name: 'Export SVG' })
		.getByRole('button', { name: 'Export' })
		.click();
	expect((await downloading).suggestedFilename()).toBe('Untitled world.svg');
});
