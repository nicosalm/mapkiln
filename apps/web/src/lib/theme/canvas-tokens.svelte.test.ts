import { afterEach, describe, expect, it } from 'vitest';
import '../styles/tokens.css';
import { CANVAS_TOKEN_NAMES, readCanvasTokens, toCss, toHex } from './canvas-tokens';
import { durationMs } from './duration';

const DARK_CLASS = 'dark';

describe('canvas token bridge', () => {
	afterEach(() => {
		document.documentElement.classList.remove(DARK_CLASS);
		document.documentElement.style.removeProperty('--duration-base');
	});

	it('reads how long a motion lasts, however its token is written', () => {
		for (const [written, ms] of [
			['200ms', 200],
			['.2s', 200],
			['0ms', 0],
		] as const) {
			document.documentElement.style.setProperty('--duration-base', written);
			expect(durationMs('--duration-base')).toBeCloseTo(ms);
		}
	});

	it('resolves every token to an opaque sRGB color', () => {
		const tokens = readCanvasTokens();
		for (const name of CANVAS_TOKEN_NAMES) {
			expect(tokens[name].a).toBe(1);
		}
	});

	it('writes a color as a palette does, its leading zeros kept', () => {
		expect(toCss({ r: 0, g: 10, b: 255, a: 1 })).toBe('#000aff');
	});

	it('follows the dark theme', () => {
		const light = readCanvasTokens();
		document.documentElement.classList.add(DARK_CLASS);
		const dark = readCanvasTokens();
		expect(toHex(dark.fg)).not.toBe(toHex(light.fg));
		expect(toHex(dark['surface-sunken'])).not.toBe(toHex(light['surface-sunken']));
	});
});
