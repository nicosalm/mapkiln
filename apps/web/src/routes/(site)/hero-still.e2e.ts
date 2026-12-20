// Renders the still the landing page's editor stands on until it draws its own map (PLAN D94),
// from the editor itself, in both schemes: `RENDER_STILLS=1 pnpm --filter web test:e2e hero-still`.
// The unit test beside `demo-still.ts` fails until it is run again after the world changes.
import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { demoStillOf } from '../../lib/worlds/demo-still';

const ASSETS = new URL('../../lib/assets/landing/', import.meta.url);
/** A laptop's window at two device pixels: the frame stands at about 685 by 428 there. */
const WINDOW = { width: 1440, height: 900 };
const DEVICE_PIXELS = 2;
const WEBP_QUALITY = 0.7;
/** Long enough for the map's faces and textures to settle after its first frame. */
const SETTLE_MS = 3000;
const ONLY_THE_MAP =
	'figure * { visibility: hidden !important } figure canvas { visibility: visible !important }';

test.skip(!process.env.RENDER_STILLS, 'Renders the landing page’s still: RENDER_STILLS=1');

for (const scheme of ['light', 'dark'] as const) {
	test(`the landing page's still, ${scheme}`, async ({ browser }) => {
		const context = await browser.newContext({
			viewport: WINDOW,
			deviceScaleFactor: DEVICE_PIXELS,
			colorScheme: scheme,
		});
		const page = await context.newPage();
		await page.goto('/');
		const frame = page.locator('figure').first();
		await expect(frame.locator('canvas')).toBeVisible();
		// The still goes once the editor has drawn its own map.
		await expect(frame.locator('img')).toHaveCount(0, { timeout: 60_000 });
		await page.mouse.move(0, 0);
		await page.waitForTimeout(SETTLE_MS);
		await page.addStyleTag({ content: ONLY_THE_MAP });
		const png = await frame.locator('canvas').screenshot();
		const webp = await page.evaluate(
			async ({ base64, quality }) => {
				const image = new Image();
				image.src = `data:image/png;base64,${base64}`;
				await image.decode();
				const canvas = document.createElement('canvas');
				canvas.width = image.naturalWidth;
				canvas.height = image.naturalHeight;
				canvas.getContext('2d')?.drawImage(image, 0, 0);
				return canvas.toDataURL('image/webp', quality).split(',')[1] ?? '';
			},
			{ base64: png.toString('base64'), quality: WEBP_QUALITY },
		);
		writeFileSync(new URL(`hero-${scheme}.webp`, ASSETS), Buffer.from(webp, 'base64'));
		writeFileSync(new URL('hero-still.json', ASSETS), `${JSON.stringify({ of: demoStillOf() })}\n`);
		await context.close();
	});
}
