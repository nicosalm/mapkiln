import { describe, expect, it } from 'vitest';
import { gridActionLabel, nextGridMode, readGridMode, saveGridMode } from './grid';

describe('grid mode', () => {
	it('cycles off → dots → lines → off', () => {
		expect(nextGridMode('off')).toBe('dots');
		expect(nextGridMode('dots')).toBe('lines');
		expect(nextGridMode('lines')).toBe('off');
	});

	it('names what the next click does', () => {
		expect(gridActionLabel('off')).toBe('Show dot grid');
		expect(gridActionLabel('dots')).toBe('Show grid lines');
		expect(gridActionLabel('lines')).toBe('Hide grid');
	});

	it('remembers the choice and ignores anything else stored', () => {
		saveGridMode('lines');
		expect(readGridMode()).toBe('lines');
		localStorage.setItem('mapkiln:grid', 'checkerboard');
		expect(readGridMode()).toBe('off');
	});
});
