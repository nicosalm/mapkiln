// Whether a world's picture shows anything. A world with no land is drawn as its open sea alone
// (`preview.ts`), one color from edge to edge, which on a card reads as a picture that failed to
// load: the card says in words that nothing is drawn (`world-picture.svelte`). The picture itself
// is asked, so every picture answers alike, whichever browser drew it and whenever.

/**
 * The picture is read this small. Land is framed to fill a picture, with the shallows round it,
 * so no map is lost between the samples.
 */
const SAMPLE = { widthPx: 160, heightPx: 80 } as const;
/** How far a channel may lie from the first sample's and count as the same color: what an image's compression adds to a flat one. */
const SAME_COLOR_WITHIN = 3;
/** Red, green, blue and opacity. */
const CHANNELS = 4;
const OPACITY = 3;

/** Whether these pixels, four channels each, are all of one color. */
export function oneColor(pixels: Uint8ClampedArray): boolean {
	for (let at = CHANNELS; at < pixels.length; at++) {
		const first = pixels[at % CHANNELS] ?? 0;
		if (Math.abs((pixels[at] ?? 0) - first) > SAME_COLOR_WITHIN) return false;
	}
	return true;
}

/** Whether a picture that has loaded is of one color; a picture that cannot be read counts as drawn. */
export function isBlankPicture(picture: HTMLImageElement): boolean {
	const context = new OffscreenCanvas(SAMPLE.widthPx, SAMPLE.heightPx).getContext('2d', {
		willReadFrequently: true,
	});
	if (!context) return false;
	try {
		context.drawImage(picture, 0, 0, SAMPLE.widthPx, SAMPLE.heightPx);
		const { data } = context.getImageData(0, 0, SAMPLE.widthPx, SAMPLE.heightPx);
		// A map covers its whole picture: where the first sample is clear, nothing was drawn to read.
		return data[OPACITY] !== 0 && oneColor(data);
	} catch {
		return false;
	}
}
