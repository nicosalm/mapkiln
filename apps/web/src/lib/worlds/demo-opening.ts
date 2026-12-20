// What the landing page's world opens as (PLAN D94), apart from the world itself, so the page
// can draw its first frame from it before the editor and the engine are read.
import type { View } from '../editor/view';

/**
 * The seed of the landing page's world. Fixed, so every visitor meets the same continent and
 * the page's still of it is what the editor goes on to draw.
 */
export const DEMO_SEED = 11;
/**
 * Where the landing page's editor opens: the west of the continent, its range running down to a
 * bay, a lake beside a forest and a chain of islands offshore, with open sea to paint on.
 */
export const DEMO_VIEW: View = { centerX: -700_000, centerY: -150_000, magnification: 3 };

/**
 * The landing page's world is the starter continent with two settlements on it, a capital by a
 * bay and a city on a river, joined by a road over the range: a first stroke across the road
 * shows it finding a new way. Neither is smaller than a city, whose name the opening view shows
 * in full (a town's fades in only closer). Their names are Nico's. Every other starter continent
 * has none (PLAN D119).
 */
export const DEMO_PLACES = {
	capital: { name: 'Altham', classId: 'capital', at: { x: -960_000, y: -110_000 } },
	river: { name: 'Orilar', classId: 'city', at: { x: -560_000, y: 330_000 }, on: 'course' },
	/**
	 * Drawn as a person would draw it, roughly: round the head of the bay along the foot of the
	 * range, over it where it is lowest, and down to the river. Its way is found within `corridorM` of that.
	 */
	road: {
		classId: 'road',
		through: [
			{ x: -860_000, y: -20_000 },
			{ x: -760_000, y: 70_000 },
			{ x: -620_000, y: 150_000 },
		],
		corridorM: 50_000,
	},
} as const;
