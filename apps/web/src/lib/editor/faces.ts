// The faces names are set in on the map: the text package's files, served with the app. The
// page reads them to draw labels and the engine worker to set them, a typeface at a time, as
// a world asks for it; each file is read once wherever this runs.
import {
	FACE_STYLES,
	Face,
	type FaceSet,
	type FaceStyle,
	faceIdOf,
	TYPEFACE_FILES,
	type Typeface,
} from '@map/text';
import geometricItalic from '@map/text/fonts/KilnGeometric-Italic.ttf?url';
import geometricMedium from '@map/text/fonts/KilnGeometric-Medium.ttf?url';
import geometricRegular from '@map/text/fonts/KilnGeometric-Regular.ttf?url';
import geometricSemibold from '@map/text/fonts/KilnGeometric-SemiBold.ttf?url';
import handRegular from '@map/text/fonts/KilnHand-Regular.ttf?url';
import sansItalic from '@map/text/fonts/KilnSans-Italic.ttf?url';
import sansMedium from '@map/text/fonts/KilnSans-Medium.ttf?url';
import sansRegular from '@map/text/fonts/KilnSans-Regular.ttf?url';
import sansSemibold from '@map/text/fonts/KilnSans-SemiBold.ttf?url';
import serifItalic from '@map/text/fonts/KilnSerif-Italic.ttf?url';
import serifMedium from '@map/text/fonts/KilnSerif-Medium.ttf?url';
import serifRegular from '@map/text/fonts/KilnSerif-Regular.ttf?url';
import serifSemibold from '@map/text/fonts/KilnSerif-SemiBold.ttf?url';

/** Where each file is served, by its name. */
const URLS: Readonly<Record<string, string>> = {
	[TYPEFACE_FILES.sans.regular]: sansRegular,
	[TYPEFACE_FILES.sans.medium]: sansMedium,
	[TYPEFACE_FILES.sans.semibold]: sansSemibold,
	[TYPEFACE_FILES.sans.italic]: sansItalic,
	[TYPEFACE_FILES.serif.regular]: serifRegular,
	[TYPEFACE_FILES.serif.medium]: serifMedium,
	[TYPEFACE_FILES.serif.semibold]: serifSemibold,
	[TYPEFACE_FILES.serif.italic]: serifItalic,
	[TYPEFACE_FILES.hand.regular]: handRegular,
	[TYPEFACE_FILES.geometric.regular]: geometricRegular,
	[TYPEFACE_FILES.geometric.medium]: geometricMedium,
	[TYPEFACE_FILES.geometric.semibold]: geometricSemibold,
	[TYPEFACE_FILES.geometric.italic]: geometricItalic,
};

/** Each file read, as a face, by its name: a file every style of a typeface takes is one face. */
const read = new Map<string, Promise<Face>>();

/** A typeface's face for a style, its file read once. A read that fails is tried again at the next call. */
export function face(typeface: Typeface, style: FaceStyle): Promise<Face> {
	const file = TYPEFACE_FILES[typeface][style];
	let reading = read.get(file);
	if (!reading) {
		const first = FACE_STYLES.find((each) => TYPEFACE_FILES[typeface][each] === file) ?? style;
		reading = (async () => {
			const response = await fetch(URLS[file] ?? file);
			if (!response.ok) throw new Error(`The face ${file} could not be read: ${response.status}`);
			return new Face(faceIdOf(typeface, first), await response.arrayBuffer());
		})().catch((error: unknown) => {
			read.delete(file);
			throw error;
		});
		read.set(file, reading);
	}
	return reading;
}

/** The faces of each typeface asked for, by typeface: the same set each time, once read. */
const sets = new Map<Typeface, Promise<FaceSet>>();

/** Every face of a typeface, read once wherever this runs. A read that fails is tried again at the next call. */
export function faces(typeface: Typeface): Promise<FaceSet> {
	let reading = sets.get(typeface);
	if (!reading) {
		reading = Promise.all(
			FACE_STYLES.map(
				async (style) => [faceIdOf(typeface, style), await face(typeface, style)] as const,
			),
		)
			.then((read): FaceSet => new Map(read))
			.catch((error: unknown) => {
				sets.delete(typeface);
				throw error;
			});
		sets.set(typeface, reading);
	}
	return reading;
}

/**
 * Fetches every face's file into the browser's cache without reading it, so that a typeface
 * chosen later is set without a connection: a file is otherwise first fetched when its
 * typeface is first shown.
 */
export async function fetchEveryFace(): Promise<void> {
	await Promise.all(
		Object.values(URLS).map(async (url) => {
			const response = await fetch(url);
			await response.arrayBuffer();
		}),
	);
}

/** The family a typeface's map faces go by as type on the page, once `givePage` has given them. */
export const PAGE_FAMILY: Record<Typeface, string> = {
	sans: 'Kiln Map Sans',
	serif: 'Kiln Map Serif',
	hand: 'Kiln Map Hand',
	geometric: 'Kiln Map Geometric',
};
/** Each style of a face as the page asks for it. */
const PAGE_STYLE: Record<FaceStyle, FontFaceDescriptors> = {
	regular: { weight: '400', style: 'normal' },
	medium: { weight: '500', style: 'normal' },
	semibold: { weight: '600', style: 'normal' },
	italic: { weight: '400', style: 'italic' },
};
const given = new Set<Typeface>();

/**
 * Gives the page a typeface's map faces under its own family, once, so a name on the page (its
 * Details' title) is set in the face it is set in on the map. A face that fails to load leaves
 * the page's own sans in its place.
 */
export function givePage(typeface: Typeface): void {
	if (given.has(typeface) || typeof document === 'undefined') return;
	given.add(typeface);
	for (const style of FACE_STYLES) {
		const url = URLS[TYPEFACE_FILES[typeface][style]];
		if (!url) continue;
		const font = new FontFace(PAGE_FAMILY[typeface], `url(${url})`, PAGE_STYLE[style]);
		document.fonts.add(font);
		font
			.load()
			.catch((error: unknown) =>
				console.warn(`The ${typeface} face could not be given the page`, error),
			);
	}
}
