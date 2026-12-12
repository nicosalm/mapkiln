// Start drawing, as the site's pages offer it. What makes a world (the document, its storage,
// the editor's settings) is read when it is asked for, so a page that only offers it loads none.

import type { WorldStart } from './worlds';

/** Makes a new world, blank or with a starter continent, and opens it in the editor (`startWorld`). */
export async function startDrawing(start: WorldStart = 'blank'): Promise<void> {
	const { startWorld } = await import('./start');
	await startWorld(start);
}
