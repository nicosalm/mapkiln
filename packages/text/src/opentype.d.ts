// What this package reads of opentype.js: parsing a font, its metrics, a glyph's advance and
// outline, and the kerning between two glyphs. It is imported as its ES module build by path:
// the package names a UMD build as its main entry, which has no named exports, and some
// bundlers' server builds take that one.
declare module 'opentype.js/dist/opentype.mjs' {
	export interface PathCommand {
		type: 'M' | 'L' | 'Q' | 'C' | 'Z';
		x?: number;
		y?: number;
		x1?: number;
		y1?: number;
		x2?: number;
		y2?: number;
	}

	export interface Glyph {
		index: number;
		advanceWidth?: number;
		path: { commands: PathCommand[] };
	}

	export interface Font {
		unitsPerEm: number;
		ascender: number;
		descender: number;
		numGlyphs: number;
		tables: { os2?: { sCapHeight?: number; sxHeight?: number } };
		glyphs: { get(index: number): Glyph };
		charToGlyphIndex(char: string): number;
		getKerningValue(left: number, right: number): number;
	}

	export function parse(buffer: ArrayBuffer): Font;
}
