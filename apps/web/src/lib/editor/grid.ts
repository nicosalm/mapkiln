// The editor's optional alignment grid: a drawing aid on screen, never part of the map.

const STORAGE_KEY = 'mapkiln:grid';
const SHOWN = 'on';
const HIDDEN = 'off';

/** Whether this browser last showed the grid. Storage may be unavailable, which just means hidden. */
export function readGridShown(): boolean {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		// Earlier versions stored the kind of grid shown.
		return stored !== null && stored !== HIDDEN;
	} catch {
		return false;
	}
}

export function saveGridShown(shown: boolean): void {
	try {
		localStorage.setItem(STORAGE_KEY, shown ? SHOWN : HIDDEN);
	} catch {
		// A preference that can't be stored only lasts for this page.
	}
}
