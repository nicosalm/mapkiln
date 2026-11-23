// Ink: professional monochrome cartography. A crisp coast over a faint water tone, with
// engraved-style water lining that thins and spreads out to sea. Sizes are paper millimeters.
// Softer inks are opaque pre-mixed tones (ink over water), never transparency, so overlapping
// segments never darken.
import type { Palette } from './palette';

export interface EchoLine {
	offsetMm: number;
	widthMm: number;
	/** Closing radius: bridges inlets narrower than this, so outer lines run smoother. */
	smoothingMm: number;
}

export interface InkStyle {
	id: string;
	palette: Palette;
	coastWidthMm: number;
	echoLines: EchoLine[];
	echoWobbleMm: number;
	echoWobbleWavelengthMm: number;
	echoSimplifyMm: number;
}

export const inkStyle: InkStyle = {
	id: 'builtin:ink',
	palette: {
		light: {
			paper: '#fdfcfa',
			water: '#f2f4f5',
			ink: '#1b1c1e',
			'ink-soft': '#717274',
			'ink-faint': '#bcbebf',
		},
		dark: {
			paper: '#202226',
			water: '#17191c',
			ink: '#ebe8e1',
			'ink-soft': '#969592',
			'ink-faint': '#4c4d4d',
		},
	},
	coastWidthMm: 0.34,
	echoLines: [
		{ offsetMm: 0.85, widthMm: 0.18, smoothingMm: 1.2 },
		{ offsetMm: 1.85, widthMm: 0.15, smoothingMm: 2 },
		{ offsetMm: 3.05, widthMm: 0.12, smoothingMm: 2.8 },
		{ offsetMm: 4.5, widthMm: 0.1, smoothingMm: 3.6 },
	],
	echoWobbleMm: 0.06,
	echoWobbleWavelengthMm: 8,
	echoSimplifyMm: 0.3,
};
