// Making a world in an end-to-end test, as the worlds page offers it (PLAN D94).
import type { Page } from '@playwright/test';
import { START_LABELS } from '../worlds/start-labels';
import type { WorldStart } from '../worlds/worlds';

/** Presses New world on the worlds page and takes what it is to begin with from the menu. */
export async function makeWorld(page: Page, start: WorldStart = 'blank'): Promise<void> {
	await page.getByRole('button', { name: 'New world' }).first().click();
	await page.getByRole('menuitem', { name: START_LABELS[start] }).click();
}
