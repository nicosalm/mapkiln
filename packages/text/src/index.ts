// Text for the map's labels (PLAN D30): the faces, reading them, setting a line of text in
// one, and the fields a screen draws glyphs from. No DOM: the engine sets text with it.
export {
	type Contours,
	Face,
	type FaceSet,
	type GlyphBox,
	loadFaces,
	type PathStep,
} from './face';
export { FACE_FILES, FACE_IDS, type FaceId } from './faces';
export { type GlyphField, glyphField } from './field';
export { type Shaped, shape } from './shape';
