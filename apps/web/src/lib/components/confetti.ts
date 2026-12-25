// How confetti flies (`confetti.svelte`): each piece is thrown up from one point toward a place of
// its own across the card, is slowed by the air and falls past the card's foot. Where a piece is
// follows from the time alone, so a slow frame drops nothing.

/** CSS pixels to a pixel of the site's ink scenes, whose grid the pieces are cut and placed on. */
const PIXEL_PX = 2;
export const PIECE_COUNT = 120;
/** How fast the air stops a piece, and what pulls it down: together, how fast it falls. */
const DRAG_PER_S = 2.2;
const GRAVITY_PX_PER_S2 = 720;
const FALL_PX_PER_S = GRAVITY_PX_PER_S2 / DRAG_PER_S;
const RISE_LEAST_PX_PER_S = 420;
const RISE_MOST_PX_PER_S = 1100;
/** A piece is a square, narrower as it turns over in the air. */
const SIDE_LEAST_PIXELS = 3;
const SIDE_MOST_PIXELS = 4;
const TURNS_LEAST_PER_S = 0.8;
const TURNS_MOST_PER_S = 2.2;
const SWAY_PX = 8;
const FULL_TURN = 2 * Math.PI;

export interface Piece {
	/** Which of the colors it is cut from, as a share of them. */
	color: number;
	sidePixels: number;
	/** Where across the card it is thrown to, from where it starts. */
	reachPx: number;
	risePxPerS: number;
	turnsPerS: number;
	/** How far round it is as it is thrown. */
	turned: number;
}

/** What a piece covers at a time, in CSS pixels from where it was thrown, down being positive. */
export interface Patch {
	x: number;
	y: number;
	width: number;
	height: number;
}

const between = (least: number, most: number, share: number) => least + (most - least) * share;
const onGrid = (px: number) => Math.round(px / PIXEL_PX) * PIXEL_PX;

/** Pieces to throw from a point with `leftPx` of the card to its left and `rightPx` to its right. */
export function throwPieces(
	leftPx: number,
	rightPx: number,
	random: () => number = Math.random,
): Piece[] {
	return Array.from({ length: PIECE_COUNT }, () => ({
		color: random(),
		sidePixels: Math.round(between(SIDE_LEAST_PIXELS, SIDE_MOST_PIXELS, random())),
		reachPx: between(-leftPx, rightPx, random()),
		risePxPerS: between(RISE_LEAST_PX_PER_S, RISE_MOST_PX_PER_S, random()),
		turnsPerS: between(TURNS_LEAST_PER_S, TURNS_MOST_PER_S, random()),
		turned: random(),
	}));
}

export function patchAt(piece: Piece, seconds: number): Patch {
	const slowed = 1 - Math.exp(-DRAG_PER_S * seconds);
	const turn = FULL_TURN * (piece.turned + piece.turnsPerS * seconds);
	const x = piece.reachPx * slowed + SWAY_PX * slowed * Math.sin(turn);
	const y = FALL_PX_PER_S * seconds - ((piece.risePxPerS + FALL_PX_PER_S) / DRAG_PER_S) * slowed;
	const edgeOn = Math.max(1, Math.round(piece.sidePixels * Math.abs(Math.cos(turn))));
	return {
		x: onGrid(x),
		y: onGrid(y),
		width: piece.sidePixels * PIXEL_PX,
		height: edgeOn * PIXEL_PX,
	};
}

/** Whether every piece has fallen `belowPx` under where it was thrown from. */
export const allFallen = (pieces: readonly Piece[], seconds: number, belowPx: number): boolean =>
	pieces.every((piece) => patchAt(piece, seconds).y > belowPx);
