// Built-in packs by reference (DATA_MODEL §4.11). A world names its packs and style; an
// unknown reference (from a newer app, or a removed pack) falls back to the defaults so the
// world still opens.
import { fantasyPack } from './content/fantasy';
import type { ContentPack } from './content/types';
import { atlasStyle } from './styles/atlas';
import { inkStyle } from './styles/ink';
import type { StylePack } from './styles/types';

const CONTENT_PACKS: readonly ContentPack[] = [fantasyPack];
export const STYLE_PACKS: readonly StylePack[] = [inkStyle, atlasStyle];

export const DEFAULT_CONTENT_PACK = fantasyPack;
export const DEFAULT_STYLE = inkStyle;
/** The style a world is drawn in when its color is switched on; `DEFAULT_STYLE` is the one without. */
export const COLOR_STYLE = atlasStyle;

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
