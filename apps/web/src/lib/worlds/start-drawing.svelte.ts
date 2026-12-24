// Start drawing, as every page offers it: New world on the worlds page and the site's Start
// drawing are one action. What makes a world (the document, its storage, the editor's settings)
// is read when it is asked for, so a page that only offers it loads none.
import { CHECK_CONNECTION } from '../failures';
import { notify } from '../notify';
import type { Start } from './start';

/** Most starts are done well within this, and a button that changed its words for one would only flicker. */
const SAID_AFTER_MS = 1_000;

/** The start a button says is under way, once it has taken a while. */
export const starting = $state<{ now: Start | false }>({ now: false });

/** From the press until the editor opens: one start at a time. */
let underWay = false;

/** Makes a new world and opens it in the editor (`startWorld`). */
export async function startDrawing(start: Start = 'blank'): Promise<void> {
	if (underWay) return;
	underWay = true;
	const slow = setTimeout(() => {
		starting.now = start;
	}, SAID_AFTER_MS);
	try {
		const { startWorld } = await import('./start');
		await startWorld(start);
	} catch (error) {
		console.error('Making a world failed', error);
		notify.error('Could not make a world', { description: CHECK_CONNECTION });
	} finally {
		clearTimeout(slow);
		starting.now = false;
		underWay = false;
	}
}
