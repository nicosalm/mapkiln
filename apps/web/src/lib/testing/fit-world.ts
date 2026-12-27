// Seeing the whole world in an end-to-end test, from its shortcut.
import type { Page } from '@playwright/test';

/**
 * Shows the whole world, there at once. The map flies there otherwise (PLAN D163), and a press on it
 * before it lands would end the flight and act on whatever was in view.
 */
export async function fitWorld(page: Page): Promise<void> {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.keyboard.press('ControlOrMeta+0');
	await page.emulateMedia({ reducedMotion: null });
}
