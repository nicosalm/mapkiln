// The map About opens with, in each color scheme: what the page draws, and what is read ahead as a
// link to it is followed (PLAN D124).
import type { ColorScheme } from '@map/scene';
import inkDarkHalf from '#lib/assets/about/ink-map-dark-1296.webp';
import inkDark from '#lib/assets/about/ink-map-dark-2592.webp';
import inkLightHalf from '#lib/assets/about/ink-map-light-1296.webp';
import inkLight from '#lib/assets/about/ink-map-light-2592.webp';
import { type Picture, twoWidths } from '#lib/read-ahead.js';

export const MAP = { widthPx: 2591, heightPx: 1509, halfPx: 1296 };
const SOURCES: Record<ColorScheme, readonly [string, string]> = {
	light: [inkLightHalf, inkLight],
	dark: [inkDarkHalf, inkDark],
};

/** The archipelago in Ink beside the first section's words, as the page draws it. */
export function aboutMap(scheme: ColorScheme): Picture {
	return twoWidths(SOURCES[scheme], MAP, '(min-width: 64rem) 44rem, 100vw');
}
