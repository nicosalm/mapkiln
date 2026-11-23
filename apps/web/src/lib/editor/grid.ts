// The editor's optional alignment grid: a drawing aid on screen, never part of the map.

export type GridMode = 'off' | 'dots' | 'lines';

const ORDER: readonly GridMode[] = ['off', 'dots', 'lines'];
const STORAGE_KEY = 'mapkiln:grid';

export function nextGridMode(mode: GridMode): GridMode {
	return ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length] ?? 'off';
}

/** What clicking the grid button does next. */
export function gridActionLabel(mode: GridMode): string {
	const next = nextGridMode(mode);
	return next === 'dots' ? 'Show dot grid' : next === 'lines' ? 'Show grid lines' : 'Hide grid';
}

function isGridMode(value: unknown): value is GridMode {
	return ORDER.includes(value as GridMode);
}

/** The grid this browser last used; storage may be unavailable, which just means "off". */
export function readGridMode(): GridMode {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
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
