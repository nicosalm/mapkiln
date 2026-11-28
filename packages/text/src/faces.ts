// The faces labels are set in: Kiln Sans, which is Source Sans 3 (Adobe, SIL Open Font License
// 1.1) cut to four styles, trimmed to Latin, Greek and Cyrillic, and renamed as that license
// asks of a trimmed copy (`fonts/build.py`). The files are this package's, under `fonts/`.

/** Each face's file, by the face's id. */
export const FACE_FILES = {
	'kiln-sans-regular': 'KilnSans-Regular.ttf',
	'kiln-sans-medium': 'KilnSans-Medium.ttf',
	'kiln-sans-semibold': 'KilnSans-SemiBold.ttf',
	'kiln-sans-italic': 'KilnSans-Italic.ttf',
} as const;

export type FaceId = keyof typeof FACE_FILES;

export const FACE_IDS = Object.keys(FACE_FILES) as FaceId[];
