// The faces labels are set in, four typefaces of four styles each, a world choosing which
// typeface its names are set in: Kiln Sans, Kiln Serif, Kiln Hand and Kiln Geometric, which are
// Source Sans 3, Source Serif 4 (both Adobe's), Neucha (Jovanny Lemonad's) and Jost (Owen
// Earl's), each under the SIL Open Font License 1.1, cut, trimmed to Latin, Greek and Cyrillic,
// given what they lack of those from Source Sans 3 and renamed, as that license asks of a
// trimmed copy (`fonts/build.py`). The files are this package's, under `fonts/`.

/**
 * The typefaces a world's names may be set in: a sans, a serif, a hand-lettered one and a
 * geometric sans, after the rulebooks of 1979, which were set in Futura.
 */
export const TYPEFACES = ['sans', 'serif', 'hand', 'geometric'] as const;
export type Typeface = (typeof TYPEFACES)[number];

/** What a world's names are set in until it chooses: the owner's pick of the three (PLAN D80). */
export const DEFAULT_TYPEFACE: Typeface = 'sans';

/** The styles of a typeface a name may ask for, by the class of what it names. */
export const FACE_STYLES = ['regular', 'medium', 'semibold', 'italic'] as const;
export type FaceStyle = (typeof FACE_STYLES)[number];

export type FaceId = `kiln-${Typeface}-${FaceStyle}`;

/** The face a typeface sets a style in. */
export function faceIdOf(typeface: Typeface, style: FaceStyle): FaceId {
	return `kiln-${typeface}-${style}`;
}

/**
 * Each typeface's file for each style. The hand-lettered face has one style, which every
 * role takes: a name in it is told by its size and color, not by its weight or slant.
 */
export const TYPEFACE_FILES: Record<Typeface, Record<FaceStyle, string>> = {
	sans: {
		regular: 'KilnSans-Regular.ttf',
		medium: 'KilnSans-Medium.ttf',
		semibold: 'KilnSans-SemiBold.ttf',
		italic: 'KilnSans-Italic.ttf',
	},
	serif: {
		regular: 'KilnSerif-Regular.ttf',
		medium: 'KilnSerif-Medium.ttf',
		semibold: 'KilnSerif-SemiBold.ttf',
		italic: 'KilnSerif-Italic.ttf',
	},
	hand: {
		regular: 'KilnHand-Regular.ttf',
		medium: 'KilnHand-Regular.ttf',
		semibold: 'KilnHand-Regular.ttf',
		italic: 'KilnHand-Regular.ttf',
	},
	geometric: {
		regular: 'KilnGeometric-Regular.ttf',
		medium: 'KilnGeometric-Medium.ttf',
		semibold: 'KilnGeometric-SemiBold.ttf',
		italic: 'KilnGeometric-Italic.ttf',
	},
};

/** Every face, typeface by typeface. */
export const FACE_IDS: readonly FaceId[] = TYPEFACES.flatMap((typeface) =>
	FACE_STYLES.map((style) => faceIdOf(typeface, style)),
);

/** Whether a value names a typeface: a world from elsewhere may hold anything. */
export function isTypeface(value: unknown): value is Typeface {
	return TYPEFACES.some((typeface) => typeface === value);
}
