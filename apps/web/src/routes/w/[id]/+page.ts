import { startEngineAhead } from '#lib/editor/engine-client.js';
import type { PageLoad } from './$types';

// Run as the page opens, and while the pointer rests on a link to it: the engine starts then,
// rather than once the world has been looked up and read.
export const load: PageLoad = ({ params }) => {
	startEngineAhead();
	return { worldId: params.id };
};
