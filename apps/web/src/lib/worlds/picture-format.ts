// What a world's picture is, wherever one is named: its card, its thumbnail, a link's preview. It
// stands apart from the code that draws a picture (`preview.ts`), which carries the map's whole
// raster, so a page that only names a picture loads none of that (PLAN D124).
import type { ColorScheme } from '@map/scene';

export const PICTURE_FORMAT = {
	/** The picture's size in pixels: a card's banner, at two pixels to the point. */
	widthPx: 640,
	heightPx: 320,
	/** How a picture is kept: as an image of this type. */
	imageType: 'image/webp',
	/** The most a picture may weigh as it is sent to be kept: a 640 by 320 WebP comes far under it. */
	maxBytes: 524_288,
} as const;

/** Where the engine worker says, by a world's id, that its picture was stored anew. */
export const PREVIEW_CHANNEL = 'mapkiln:previews';

export const PREVIEW_SCHEMES = ['light', 'dark'] as const satisfies readonly ColorScheme[];
