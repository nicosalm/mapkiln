// What a world says of one name's label beside what its style says (PLAN D85, DATA_MODEL §4.7):
// that it is hidden, how much larger or smaller it is set, and where it was put by hand. A name
// put by hand is set first, where it was put, whatever else is there, and every other name
// keeps clear of it: what was put is what is shown, and nudging it moves only the names near it.

/** How many places round its mark a name is tried in, and may be put in: see `labels.ts`. */
export const PLACES_ROUND_A_MARK = 8;

/** The least and the most a name's sizes may be scaled by. */
export const LABEL_SIZE_SCALE = { least: 0.5, most: 2 } as const;

/**
 * A mark's name is put no farther than this from its mark, on paper, and at a whole number of
 * steps from it either way: far past any name's own length, and fine past any pointer's aim.
 */
export const LABEL_OFFSET = { mostMm: 100, stepMm: 0.05 } as const;

/** A point on paper, in millimeters: x east, y down the page. */
export interface PaperOffset {
	x: number;
	y: number;
}

/** Where a name was put by hand. */
export type NameHeld =
	/** A mark's name, in one of the places round its mark, by its rank among them. */
	| { place: number }
	/** A mark's name, the middle of what it covers this far from its mark. */
	| { offsetMm: PaperOffset }
	/** A line's name, centered on the point of its line nearest this ground, in world meters. */
	| { at: { x: number; y: number } };

/** What a world says of one name's label: each part absent where the style's own holds. */
export interface LabelOverride {
	hidden?: true;
	/** Every size its name is set at, as a share of the size its style gives it there. */
	sizeScale?: number;
	held?: NameHeld;
}

/** What a world says of its names' labels, by their entities' ids. */
export type LabelOverrides = Readonly<Record<string, LabelOverride>>;

/** The size scale a name is set at: its own where it has one, kept within what is allowed. */
export function sizeScaleOf(override: LabelOverride | undefined): number {
	const scale = override?.sizeScale;
	if (scale === undefined || !Number.isFinite(scale)) return 1;
	return Math.min(LABEL_SIZE_SCALE.most, Math.max(LABEL_SIZE_SCALE.least, scale));
}

/** The names that are shown: those of hidden labels are set nowhere, and bar nothing. */
export function shownNames(
	names: Readonly<Record<string, string>>,
	overrides: LabelOverrides,
): Readonly<Record<string, string>> {
	let any = false;
	for (const id in overrides) if (overrides[id]?.hidden && names[id] !== undefined) any = true;
	if (!any) return names;
	const shown: Record<string, string> = {};
	for (const [id, name] of Object.entries(names)) if (!overrides[id]?.hidden) shown[id] = name;
	return shown;
}

/** The place round its mark a mark's name was put in, if it was put in one there is. */
export function heldPlace(held: NameHeld | undefined): number | undefined {
	if (!held || !('place' in held)) return undefined;
	const { place } = held;
	return Number.isInteger(place) && place >= 0 && place < PLACES_ROUND_A_MARK ? place : undefined;
}

/** How far from its mark a mark's name was put, if it was put off its places. */
export function heldOffset(held: NameHeld | undefined): PaperOffset | undefined {
	if (!held || !('offsetMm' in held)) return undefined;
	const { x, y } = held.offsetMm;
	return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
}

/** Where along its line a line's name was put, if it was. */
export function heldAt(held: NameHeld | undefined): { x: number; y: number } | undefined {
	if (!held || !('at' in held)) return undefined;
	const { x, y } = held.at;
	return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
}
