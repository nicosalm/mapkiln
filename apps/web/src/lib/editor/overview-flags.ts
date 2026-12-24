// Where the realms' flags stand on the screen in the overview (PLAN D160): each over its realm's name, or
// under it where a piece or another name is in the way there, and nowhere where both are taken.
import type { FlagLook } from './flags';

export interface ScreenBox {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** A name as it is drawn, its halo with it, and its flag where it has one. */
export interface FlaggedName {
	id: string;
	box: ScreenBox;
	/** How far its halo reaches, which its flag is edged by too. */
	edgePx: number;
	halo?: string;
	look?: FlagLook;
}

export interface PlacedFlag {
	id: string;
	look: FlagLook;
	left: number;
	top: number;
	edgePx: number;
	halo?: string;
	/** What it covers, its edge with it. */
	box: ScreenBox;
}

const meet = (a: ScreenBox, b: ScreenBox) =>
	a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** Each name's flag, clear of every name, of what else is `taken`, and of the flags before it. */
export function placedFlags(
	names: readonly FlaggedName[],
	taken: readonly ScreenBox[],
	{ widthPx, heightPx, gapPx }: { widthPx: number; heightPx: number; gapPx: number },
): PlacedFlag[] {
	const held = [...names.map(({ box }) => box), ...taken];
	const placed = new Map<string, PlacedFlag>();
	for (const { id, box, edgePx, halo, look } of names) {
		if (!look || placed.has(id)) continue;
		const left = (box.left + box.right - widthPx) / 2;
		const away = gapPx + edgePx;
		for (const top of [box.top - away - heightPx, box.bottom + away]) {
			const own = {
				left: left - edgePx,
				top: top - edgePx,
				right: left + widthPx + edgePx,
				bottom: top + heightPx + edgePx,
			};
			if (held.some((other) => meet(own, other))) continue;
			held.push(own);
			placed.set(id, { id, look, left, top, edgePx, ...(halo ? { halo } : {}), box: own });
			break;
		}
	}
	return [...placed.values()];
}
