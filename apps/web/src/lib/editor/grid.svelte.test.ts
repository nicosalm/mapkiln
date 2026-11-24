import { describe, expect, it } from 'vitest';
import { gridActionLabel, readGridShown, saveGridShown } from './grid';

describe('the alignment grid', () => {
	it('names what the next click does', () => {
		expect(gridActionLabel(false)).toBe('Show grid');
		expect(gridActionLabel(true)).toBe('Hide grid');
	});

	it('remembers the choice and ignores anything else stored', () => {
		saveGridShown(true);
		expect(readGridShown()).toBe(true);
		saveGridShown(false);
		expect(readGridShown()).toBe(false);
		localStorage.setItem('mapkiln:grid', 'checkerboard');
		expect(readGridShown()).toBe(false);
	});

	// Regression: the grid once came as lines or dots, and a grid left on then read as off.
	it('still shows a grid that an earlier version stored as shown', () => {
		for (const stored of ['lines', 'dots']) {
			localStorage.setItem('mapkiln:grid', stored);
			expect(readGridShown()).toBe(true);
		}
		localStorage.setItem('mapkiln:grid', 'off');
		expect(readGridShown()).toBe(false);
	});
});
