import { describe, expect, it } from 'vitest';
import { readGridShown, saveGridShown } from './grid';

describe('the alignment grid', () => {
	it('is remembered, and stays shown for someone who left an earlier kind of grid on', () => {
		saveGridShown(true);
		expect(readGridShown()).toBe(true);
		saveGridShown(false);
		expect(readGridShown()).toBe(false);
		for (const earlier of ['lines', 'dots']) {
			localStorage.setItem('mapkiln:grid', earlier);
			expect(readGridShown()).toBe(true);
		}
	});
});
