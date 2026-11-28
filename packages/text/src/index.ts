// Text for the map's labels (PLAN D30): the faces, reading them, setting a line of text in
// one, and the fields a screen draws glyphs from. No DOM: the engine sets text with it.
export {
	type Contours,
	Face,
	type FaceSet,
	type GlyphBox,
	loadFaces,
	type PathStep,
	pathData,
} from './face';
export {
	DEFAULT_TYPEFACE,
	FACE_IDS,
	FACE_STYLES,
	type FaceId,
	type FaceStyle,
	faceIdOf,
	isTypeface,
	TYPEFACE_FILES,
	TYPEFACES,
	type Typeface,
} from './faces';
export { type GlyphField, glyphField } from './field';
export { type Shaped, shape } from './shape';
