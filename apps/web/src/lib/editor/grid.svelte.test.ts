import { describe, expect, it } from 'vitest';
import { gridActionLabel, nextGridMode, readGridMode, saveGridMode } from './grid';

describe('the alignment grid', () => {
	it('steps from off to lines to dots and back to off', () => {
		expect(nextGridMode('off')).toBe('lines');
		expect(nextGridMode('lines')).toBe('dots');
		expect(nextGridMode('dots')).toBe('off');
	});

	it('names what the next click does', () => {
		expect(gridActionLabel('off')).toBe('Show grid');
		expect(gridActionLabel('lines')).toBe('Show dot grid');
		expect(gridActionLabel('dots')).toBe('Hide grid');
	});

	it('remembers the choice and ignores anything else stored', () => {
		for (const mode of ['lines', 'dots', 'off'] as const) {
			saveGridMode(mode);
			expect(readGridMode()).toBe(mode);
		}
		localStorage.setItem('mapkiln:grid', 'checkerboard');
		expect(readGridMode()).toBe('off');
	});

	// Regression: a grid left on while it was a single toggle must not read as off.
	it('shows the grid as lines where an earlier version stored it as shown', () => {
		localStorage.setItem('mapkiln:grid', 'on');
		expect(readGridMode()).toBe('lines');
	});
});
