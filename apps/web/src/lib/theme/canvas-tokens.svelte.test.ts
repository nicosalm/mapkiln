import { afterEach, describe, expect, it } from 'vitest';
import '../styles/tokens.css';
import { CANVAS_TOKEN_NAMES, readCanvasTokens, toHex } from './canvas-tokens';

const DARK_CLASS = 'dark';

describe('canvas token bridge', () => {
	afterEach(() => document.documentElement.classList.remove(DARK_CLASS));

	it('resolves every token to an opaque sRGB color', () => {
		const tokens = readCanvasTokens();
		for (const name of CANVAS_TOKEN_NAMES) {
			expect(tokens[name].a).toBe(1);
		}
	});

	it('follows the dark theme', () => {
		const light = readCanvasTokens();
		document.documentElement.classList.add(DARK_CLASS);
		const dark = readCanvasTokens();
		expect(toHex(dark.fg)).not.toBe(toHex(light.fg));
		expect(toHex(dark['surface-sunken'])).not.toBe(toHex(light['surface-sunken']));
	});
});
