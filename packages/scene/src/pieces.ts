// What everyone who draws a piece, or finds one under a pointer, agrees on (PLAN D161). A piece is part
// of the map: it keeps one size on it at every zoom, as a settlement's mark and a name do.
import type { PieceItem } from './index';

/** What a piece covers of the page, as shares of its picture's side about its foot. */
export const PIECE_BODY = {
	carved: { halfWidth: 0.2, above: 0.6, below: 0.12 },
	token: { halfWidth: 0.3, above: 0.3, below: 0.24 },
} as const;

/** Where a piece's foot is drawn on the page, in world meters: its ground lifted by the tilt, and clear of other pieces. */
export function pieceFoot(
	{ x, y, heightM, aside }: Pick<PieceItem, 'x' | 'y' | 'heightM' | 'aside'>,
	liftPerM: number,
): { x: number; y: number } {
	return { x: x + aside.x, y: y - heightM * liftPerM + aside.y };
}
