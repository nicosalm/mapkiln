// Built-in packs by reference (DATA_MODEL §4.11). A world names its packs and style; an
// unknown reference (from a newer app, or a removed pack) falls back to the defaults so the
// world still opens.
import { fantasyPack } from './content/fantasy';
import type { ContentPack } from './content/types';
import { inkStyle, type StylePack } from './styles/ink';

const CONTENT_PACKS: readonly ContentPack[] = [fantasyPack];
const STYLE_PACKS: readonly StylePack[] = [inkStyle];

export const DEFAULT_CONTENT_PACK = fantasyPack;
export const DEFAULT_STYLE = inkStyle;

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
