// The editor's optional alignment grid: a drawing aid on screen, never part of the map.

const STORAGE_KEY = 'mapkiln:grid';
const SHOWN = 'on';
const HIDDEN = 'off';
/** What was stored for a shown grid while it came in two kinds: still read as shown. */
const SHOWN_AS_KIND = ['lines', 'dots'];

/** What clicking the grid button does next. */
export function gridActionLabel(shown: boolean): string {
	return shown ? 'Hide grid' : 'Show grid';
}

/** Whether this browser last had the grid on; storage may be unavailable, which just means off. */
export function readGridShown(): boolean {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		return stored === SHOWN || (stored !== null && SHOWN_AS_KIND.includes(stored));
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
