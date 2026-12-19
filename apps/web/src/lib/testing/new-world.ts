// Making a world in an end-to-end test, as the worlds page offers it (PLAN D94).
import type { Page } from '@playwright/test';

/** Presses New world on the worlds page and takes what it is to begin with from the menu. */
export async function makeWorld(
	page: Page,
	start: 'Blank world' | 'Generate a Starter continent' = 'Blank world',
): Promise<void> {
	await page.getByRole('button', { name: 'New world' }).first().click();
	await page.getByRole('menuitem', { name: start }).click();
}
