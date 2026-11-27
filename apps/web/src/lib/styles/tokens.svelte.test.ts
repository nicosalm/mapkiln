// Text must read on every surface it may lie on, in both themes (WCAG 2.2 AA): the tokens
// are checked against each other here, since no one component shows every pairing.
import { afterEach, describe, expect, it } from 'vitest';
import './tokens.css';

const DARK_CLASS = 'dark';
const THEMES = ['light', DARK_CLASS] as const;
const TEXT = ['fg', 'fg-muted'] as const;
const SURFACES = [
	'surface',
	'surface-sunken',
	'surface-raised',
	'surface-hover',
	'overlay',
] as const;
/** WCAG 2.2 AA, for text of ordinary size against what it lies on. */
const AA_TEXT_CONTRAST = 4.5;

const CHANNEL_MAX = 255;
/** How sRGB's channels count toward relative luminance, and how a channel is made linear (WCAG 2.2). */
const LUMINANCE_SHARES = [0.2126, 0.7152, 0.0722] as const;
const LINEAR_BELOW = 0.04045;
const LINEAR_SLOPE = 12.92;
const GAMMA_OFFSET = 0.055;
const GAMMA = 2.4;
/** What WCAG adds to each luminance of a contrast ratio, for the light a screen reflects. */
const FLARE = 0.05;

/** A token's color as the browser draws it: its red, green and blue of 255. */
function colorOf(token: string): number[] {
	const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('2D canvas context unavailable');
	const css = getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
	expect(css, token).not.toBe('');
	context.fillStyle = css;
	context.fillRect(0, 0, 1, 1);
	return [...context.getImageData(0, 0, 1, 1).data].slice(0, LUMINANCE_SHARES.length);
}

function luminance(color: number[]): number {
	return color.reduce((sum, channel, k) => {
		const share = channel / CHANNEL_MAX;
		const linear =
			share <= LINEAR_BELOW
				? share / LINEAR_SLOPE
				: ((share + GAMMA_OFFSET) / (1 + GAMMA_OFFSET)) ** GAMMA;
		return sum + linear * (LUMINANCE_SHARES[k] ?? 0);
	}, 0);
}

function contrast(a: number[], b: number[]): number {
	const [darker = 0, lighter = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
	return (lighter + FLARE) / (darker + FLARE);
}

describe('the text tokens', () => {
	afterEach(() => document.documentElement.classList.remove(DARK_CLASS));

	it('tell black from white as far apart as two colors can be', () => {
		const MOST_CONTRAST = 21;
		expect(contrast([0, 0, 0], [CHANNEL_MAX, CHANNEL_MAX, CHANNEL_MAX])).toBeCloseTo(MOST_CONTRAST);
	});

	describe.each(THEMES)('in the %s theme', (theme) => {
		it.each(TEXT.flatMap((text) => SURFACES.map((surface) => [text, surface] as const)))(
			'%s reads on %s',
			(text, surface) => {
				document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
				expect(contrast(colorOf(text), colorOf(surface))).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
			},
		);
	});
});
