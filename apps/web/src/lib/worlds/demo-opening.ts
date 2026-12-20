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
