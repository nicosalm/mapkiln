// Where the realms' flags stand on the page in the overview (PLAN D160): each over its realm's name, or
// under it where a piece or another name is in the way there, and nowhere where both are taken. Names,
// pieces and flags all keep one size on the map, so a flag stands in the same place in every view.
import type { Bounds } from '@map/scene';
import type { FlagLook } from './flags';

/** A name as it is drawn on the page, in world meters, and its flag where it has one. */
export interface FlaggedName {
	id: string;
	/** What it covers, its halo with it. */
	box: Bounds;
	/** How far its halo reaches, which its flag is edged by too. */
	edgeM: number;
	halo?: string;
	look?: FlagLook;
}

export interface PlacedFlag {
	id: string;
	look: FlagLook;
	/** Its top left corner, inside its edge. */
	x: number;
	y: number;
	edgeM: number;
	halo?: string;
	/** What it covers, its edge with it. */
	box: Bounds;
	/**
	 * Where a pointer means its realm: the flag, the name in line with it and the space between. A
	 * selected realm's name grows and moves its flag, which stays in line with where it was.
	 */
	sign: Bounds;
}

const meet = (a: Bounds, b: Bounds) =>
	a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;

/** Each name's flag, clear of every name, of what else is `taken`, and of the flags before it. */
export function placedFlags(
	names: readonly FlaggedName[],
	taken: readonly Bounds[],
	{ widthM, heightM, gapM }: { widthM: number; heightM: number; gapM: number },
): PlacedFlag[] {
	const held = [...names.map(({ box }) => box), ...taken];
	const placed = new Map<string, PlacedFlag>();
	for (const { id, box, edgeM, halo, look } of names) {
		if (!look || placed.has(id)) continue;
		const x = (box.minX + box.maxX - widthM) / 2;
		const away = gapM + edgeM;
		for (const y of [box.minY - away - heightM, box.maxY + away]) {
			const own = {
				minX: x - edgeM,
				minY: y - edgeM,
				maxX: x + widthM + edgeM,
				maxY: y + heightM + edgeM,
			};
			if (held.some((other) => meet(own, other))) continue;
			held.push(own);
			const sign = {
				...own,
				minY: Math.min(own.minY, box.minY),
				maxY: Math.max(own.maxY, box.maxY),
			};
			placed.set(id, { id, look, x, y, edgeM, ...(halo ? { halo } : {}), box: own, sign });
			break;
		}
	}
	return [...placed.values()];
}
