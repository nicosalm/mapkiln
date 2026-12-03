// Exporting the map from the editor (PLAN §5, Export): an image of the size chosen and an SVG
// document, each of the land with clear water round it, downloaded under the world's name.
import { readFile, writeFile } from 'node:fs/promises';
import { createSession, createWorldDoc, exportWorldFile, paintStroke, placePoint } from '@map/doc';
import { archipelagoSettlements, archipelagoWorld } from '@map/engine/fixtures';
import { expect, test } from '@playwright/test';
import { NEW_WORLD_INIT } from '../../../lib/worlds/worlds';

const NAME = 'Exported isles';
const PNG_WIDTH_AT = 16;
const PNG_HEIGHT_AT = 20;
const TWO_K = { width: 2048, height: 1024 };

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

test('exports the map as an image of the size chosen and as an SVG document', async ({
	page,
}, testInfo) => {
	test.setTimeout(240_000);
	const file = testInfo.outputPath('isles.world');
	await writeFile(file, archipelagoFile());
	await page.goto('/worlds');
	await page.getByLabel('Import a world file').setInputFiles(file);
	await page.getByRole('listitem').filter({ hasText: NAME }).getByRole('link').click();
	await expect(page.getByText('Opening the world')).toHaveCount(0, { timeout: 120_000 });

	const exportMenu = page.getByRole('button', { name: 'Export', exact: true });
	await exportMenu.click();
	await page.getByRole('menuitem', { name: 'Export image…' }).click();
	const dialog = page.getByRole('dialog', { name: 'Export image' });
	await dialog.getByRole('radio', { name: '2K' }).click();
	await expect(dialog.getByText(`${TWO_K.width} × ${TWO_K.height} px`)).toBeVisible();
	let downloading = page.waitForEvent('download', { timeout: 120_000 });
	await dialog.getByRole('button', { name: 'Export' }).click();
	const image = await downloading;
	expect(image.suggestedFilename()).toBe(`${NAME}.png`);
	const png = new DataView((await readFile(await image.path())).buffer);
	expect([png.getUint32(PNG_WIDTH_AT), png.getUint32(PNG_HEIGHT_AT)]).toEqual([
		TWO_K.width,
		TWO_K.height,
	]);
	await expect(dialog).toBeHidden();

	await exportMenu.click();
	await page.getByRole('menuitem', { name: 'Export SVG…' }).click();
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
