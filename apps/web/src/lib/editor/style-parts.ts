// What the Style panel calls the typefaces and the parts of the sheet, and the order it lists the
// parts in: one list, which Help reads as well.
import type { PieceLook, SheetPart } from '@map/engine';
import type { Typeface } from '@map/text';

export const TYPEFACE_NAMES: Record<Typeface, string> = {
	sans: 'Sans',
	serif: 'Serif',
	hand: 'Hand-lettered',
	geometric: '1979',
};

export const PIECE_LOOK_NAMES: Record<PieceLook, string> = {
	carved: 'Figures',
	token: 'Tokens',
};

export const PART_LABELS: Record<SheetPart, string> = {
	frame: 'Frame',
	title: 'Title',
	subtitle: 'Subtitle',
	north: 'Compass',
	scale: 'Scale bar',
	legend: 'Legend',
};

/**
 * The decorations in the order the panel lists them. It follows the sheet: the title and its
 * subtitle at the top left, the compass at the top right, the scale bar at the bottom left, the
 * legend at the bottom right, then the frame round them all. The engine's own order is the order
 * they are drawn in.
 */
export const MENU_PARTS = [
	'title',
	'subtitle',
	'north',
	'scale',
	'legend',
	'frame',
] as const satisfies readonly SheetPart[];
