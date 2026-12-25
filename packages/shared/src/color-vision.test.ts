import { describe, expect, it } from 'vitest';
import { apart, type Vision } from './color-vision';

const BLIND: readonly Vision[] = ['protan', 'deutan', 'tritan'];
const RED = [200, 60, 60];
const OLIVE = [120, 110, 40];
const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];
/** The distance from black to white. */
const BLACK_TO_WHITE = 100;

describe('how far apart two colors look', () => {
	it.each(['normal', ...BLIND] as const)(
		'runs from nothing to 100, black to white, for %s vision',
		(vision) => {
			expect(apart(vision, BLACK, WHITE)).toBeCloseTo(BLACK_TO_WHITE, 0);
			expect(apart(vision, RED, RED)).toBe(0);
			expect(apart(vision, RED, OLIVE)).toBe(apart(vision, OLIVE, RED));
		},
	);

	it('brings red and olive close together for red-green color blindness only', () => {
		const normal = apart('normal', RED, OLIVE);
		expect(apart('protan', RED, OLIVE)).toBeLessThan(normal / 2);
		expect(apart('deutan', RED, OLIVE)).toBeLessThan(normal / 2);
		expect(apart('tritan', RED, OLIVE)).toBeGreaterThan(normal / 2);
	});
});
