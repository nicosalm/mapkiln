// Where the landing page's world opens (PLAN D136), apart from the world itself, so the page can
// draw its first frame from it before the editor and the engine are read.
import type { View } from '../editor/view';

/**
 * The whole island, with open sea round it to paint on: its western half a realm, its eastern
 * half no one's yet.
 */
export const DEMO_VIEW: View = { centerX: 0, centerY: 37_000, magnification: 4 };
