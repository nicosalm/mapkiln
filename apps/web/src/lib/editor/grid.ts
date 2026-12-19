// The editor's optional alignment grid: a drawing aid on screen, never part of the map.

/** How the grid is drawn: not at all, as lines, or as a dot at each crossing. */
export type GridMode = 'off' | 'lines' | 'dots';

/** The order the grid's button and key step through. */
const ORDER: readonly GridMode[] = ['off', 'lines', 'dots'];
const STORAGE_KEY = 'mapkiln:grid';
/** What was stored for a shown grid while it was one kind: read as lines. */
const SHOWN_AS_ONE_KIND = 'on';

export function nextGridMode(mode: GridMode): GridMode {
	return ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length] ?? 'off';
}

/** What clicking the grid button does next. */
export function gridActionLabel(mode: GridMode): string {
	const next = nextGridMode(mode);
	return next === 'lines' ? 'Show grid' : next === 'dots' ? 'Show dot grid' : 'Hide grid';
}

function isGridMode(value: unknown): value is GridMode {
	return ORDER.includes(value as GridMode);
}

/** The grid this browser last used; storage may be unavailable, which just means off. */
export function readGridMode(): GridMode {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		if (stored === SHOWN_AS_ONE_KIND) return 'lines';
		return isGridMode(stored) ? stored : 'off';
	} catch {
		return 'off';
	}
}

export function saveGridMode(mode: GridMode): void {
	try {
		localStorage.setItem(STORAGE_KEY, mode);
	} catch {
		// A preference that can't be stored only lasts for this page.
	}
}
