// What the Style menu calls the typefaces and the parts of the sheet, and the order it lists the
// parts in: one list, which Help reads as well.
import type { SheetPart } from '@map/engine';
import type { Typeface } from '@map/text';

export const TYPEFACE_NAMES: Record<Typeface, string> = {
	sans: 'Sans',
	serif: 'Serif',
	hand: 'Hand-lettered',
};

export const PART_LABELS: Record<SheetPart, string> = {
	frame: 'Frame',
	title: 'Title',
	subtitle: 'Subtitle',
	north: 'North arrow',
	scale: 'Scale bar',
};

/**
 * The decorations as the menu lists them: the title and the subtitle under it, the map's
 * furniture, then the frame round it all. The engine's order is the order they are drawn in.
 */
export const MENU_PARTS = [
	'title',
	'subtitle',
	'north',
	'scale',
	'frame',
] as const satisfies readonly SheetPart[];
