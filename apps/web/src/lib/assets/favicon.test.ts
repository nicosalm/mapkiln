import { describe, expect, it } from 'vitest';
import favicon from './favicon.svg?raw';

const VIEW_BOX = /viewBox="0 0 (\d+) (\d+)"/;
const DARK_SCHEME_RULE = /@media \(prefers-color-scheme:\s*dark\)/;

describe('favicon', () => {
	it('is square, as a tab draws it', () => {
		const [, width, height] = VIEW_BOX.exec(favicon) ?? [];
		expect(width).toBeDefined();
		expect(width).toBe(height);
	});

	// Ink on a dark tab strip does not show, so the kiln turns to paper there.
	it('recolors the kiln for a dark color scheme', () => {
		expect(favicon).toMatch(DARK_SCHEME_RULE);
	});
});
