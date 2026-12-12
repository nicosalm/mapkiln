// The sizes an image is exported at, apart from the export itself: a page that only names them
// (Help) loads none of what draws a map.

/** By its width in pixels: an image's height follows the map's shape. */
export const IMAGE_SIZES = [
	{ id: '2k', label: '2K', widthPx: 2048 },
	{ id: '4k', label: '4K', widthPx: 4096 },
	{ id: '8k', label: '8K', widthPx: 8192 },
] as const;

export type ImageSize = (typeof IMAGE_SIZES)[number];
