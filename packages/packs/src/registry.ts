// Built-in packs by reference (DATA_MODEL §4.11). A world names its packs and style; an
// unknown reference (from a newer app, or a removed pack) falls back to the defaults so the
// world still opens.
import { fantasyPack } from './content/fantasy';
import type { ContentPack } from './content/types';
import { atlasStyle } from './styles/atlas';
import { canvasStyle } from './styles/canvas';
import { inkStyle } from './styles/ink';
import { parchmentStyle } from './styles/parchment';
import type { StylePack } from './styles/types';

const CONTENT_PACKS: readonly ContentPack[] = [fantasyPack];
/**
 * The styles a world may be drawn in, in the order they are offered: the one a new world is
 * drawn in first, then from plain reference to illustration (PLAN D129).
 */
export const STYLE_PACKS: readonly StylePack[] = [
	atlasStyle,
	inkStyle,
	parchmentStyle,
	canvasStyle,
];

export const DEFAULT_CONTENT_PACK = fantasyPack;
/** The style a new world is drawn in (PLAN D62), and a world whose own this app does not know. */
export const DEFAULT_STYLE = atlasStyle;

/** The first content pack the world names that this app knows. */
export function resolveContentPack(refs: readonly string[]): ContentPack {
	for (const ref of refs) {
		const pack = CONTENT_PACKS.find((candidate) => candidate.id === ref);
		if (pack) return pack;
	}
	return DEFAULT_CONTENT_PACK;
}

export function resolveStyle(ref: string): StylePack {
	return STYLE_PACKS.find((candidate) => candidate.id === ref) ?? DEFAULT_STYLE;
}
