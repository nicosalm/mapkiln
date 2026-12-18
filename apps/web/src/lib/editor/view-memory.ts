// Where each world was last looked at in this browser, so that it opens there again and not at
// its middle. Kept by the world's id, for the worlds looked at last.
import { z } from 'zod';
import { kept } from '../kept';
import type { View } from './view';

const STORAGE_KEY = 'mapkiln:views';
/** Views are kept for this many worlds: the ones looked at last. */
export const KEPT_WORLDS = 50;

const Kept = z.record(
	z.string(),
	z.object({
		centerX: z.number(),
		centerY: z.number(),
		magnification: z.number().positive(),
		/** When the world was last looked at, by the clock: the oldest go first. */
		at: z.number(),
	}),
);
type KeptViews = z.infer<typeof Kept>;

const views = kept(STORAGE_KEY, Kept);
const keptViews = (): KeptViews => views.read() ?? {};

/** Where a world was last looked at here; nothing for one not looked at here, or where nothing is kept. */
export function rememberedView(worldId: string): View | undefined {
	const view = keptViews()[worldId];
	return (
		view && { centerX: view.centerX, centerY: view.centerY, magnification: view.magnification }
	);
}

/** Keeps where a world is looked at, and lets go of the worlds looked at longest ago. */
export function rememberView(worldId: string, view: View, now = Date.now()): void {
	const latest = Object.entries({ ...keptViews(), [worldId]: { ...view, at: now } })
		.toSorted(([, a], [, b]) => b.at - a.at)
		.slice(0, KEPT_WORLDS);
	views.keep(Object.fromEntries(latest));
}
