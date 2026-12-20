// Start drawing, as every page offers it: New world on the worlds page and the site's Start
// drawing are one action. What makes a world (the document, its storage, the editor's settings)
// is read when it is asked for, so a page that only offers it loads none.
import { CHECK_CONNECTION } from '../failures';
import { notify } from '../notify';
import type { Start } from './start';

/** The start under way, from the press until the editor opens: one at a time. */
export const starting = $state<{ now: Start | false }>({ now: false });

/** Makes a new world and opens it in the editor (`startWorld`). */
export async function startDrawing(start: Start = 'blank'): Promise<void> {
	if (starting.now) return;
	starting.now = start;
	try {
		const { startWorld } = await import('./start');
		await startWorld(start);
	} catch (error) {
		console.error('Making a world failed', error);
		notify.error('Could not make a world', { description: CHECK_CONNECTION });
	} finally {
		starting.now = false;
	}
}
