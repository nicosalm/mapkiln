// The sizes an image is exported at, apart from the export itself: a page that only names them
// (Help) loads none of what draws a map.

/**
 * By the length of an image's longer side in pixels: the other follows the map's shape, so a
 * tall world is exported as tall as a wide one is wide (PLAN D133).
 */
export const IMAGE_SIZES = [
	{ id: '2k', label: '2K', longSidePx: 2048 },
	{ id: '4k', label: '4K', longSidePx: 4096 },
	{ id: '8k', label: '8K', longSidePx: 8192 },
] as const;

export type ImageSize = (typeof IMAGE_SIZES)[number];
