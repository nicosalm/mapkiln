// Pictures a page sends in a form, one WebP image per color scheme: a world's thumbnail (PLAN
// D70) or its card (D101). Anything else is refused before it reaches R2.
import type { ColorScheme } from '@map/scene';

const RIFF = 'RIFF';
const WEBP = 'WEBP';
const WEBP_TAG_AT = 8;
const TAG_LENGTH = 4;

function isWebp(bytes: Uint8Array): boolean {
	const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + TAG_LENGTH));
	return tag(0) === RIFF && tag(WEBP_TAG_AT) === WEBP;
}

/** The pictures a form carries, or none where it is not one WebP image of at most `maxBytes` per scheme. */
export async function readPictures(
	form: FormData,
	schemes: readonly ColorScheme[],
	maxBytes: number,
): Promise<Record<ColorScheme, Uint8Array> | undefined> {
	const pictures: Partial<Record<ColorScheme, Uint8Array>> = {};
	for (const scheme of schemes) {
		const file = form.get(scheme);
		if (!(file instanceof Blob) || file.size > maxBytes) return undefined;
		const bytes = new Uint8Array(await file.arrayBuffer());
		if (!isWebp(bytes)) return undefined;
		pictures[scheme] = bytes;
	}
	return pictures as Record<ColorScheme, Uint8Array>;
}
