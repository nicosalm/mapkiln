// Start drawing, as every page offers it: New world on the worlds page and the site's Start
// drawing are one action. What makes a world (the document, its storage, the editor's settings)
// and the editor it opens in are read as someone comes to a button that offers it, so a page that
// only offers it loads none.
import { preloadCode } from '$app/navigation';
import { CHECK_CONNECTION } from '../failures';
import { notify } from '../notify';
import type { Start } from './start';

/** Most starts are done well within this, and a button that changed its words for one would only flicker. */
const SAID_AFTER_MS = 1_000;

/** The start a button says is under way, once it has taken a while. */
export const starting = $state<{ now: Start | false }>({ now: false });

/** From the press until the editor opens: one start at a time. */
let underWay = false;

const EDITOR_ROUTE = '/w/[id]';

/**
 * Reads what a start needs, before one is pressed. A read that fails says nothing here: the press
 * reads again, and says so where it cannot.
 */
export function prepareStart(): void {
	const unread = () => undefined;
	void import('./start').catch(unread);
	void preloadCode(EDITOR_ROUTE).catch(unread);
}

/** For a button that starts a world: read ahead as the pointer or the keyboard comes to it, as a link's page is. */
export const START_AHEAD = { onpointerenter: prepareStart, onfocus: prepareStart };

/** Makes a new world and opens it in the editor (`startWorld`). */
export async function startDrawing(start: Start = 'blank'): Promise<void> {
	if (underWay) return;
	underWay = true;
	prepareStart();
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
