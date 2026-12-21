// Text must read on every surface it may lie on, in both themes (WCAG 2.2 AA): the tokens
// are checked against each other here, since no one component shows every pairing.
import { afterEach, describe, expect, it } from 'vitest';
import { AA_TEXT_CONTRAST, contrast } from '../theme/contrast';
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
	'tile',
	'tile-hover',
] as const;
/** Red, green and blue, without the alpha a canvas reads beside them. */
const CHANNELS = 3;
/** What a well may be let into: it is the surface's own darker step by day, and a shade laid over it by night. */
const WELL_GROUNDS = ['surface', 'surface-sunken', 'surface-raised', 'overlay'] as const;

/** A token's color as the browser draws it: its red, green and blue of 255. */
function colorOf(token: string): number[] {
	const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('2D canvas context unavailable');
	const css = getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
	expect(css, token).not.toBe('');
	context.fillStyle = css;
	context.fillRect(0, 0, 1, 1);
	return [...context.getImageData(0, 0, 1, 1).data].slice(0, CHANNELS);
}

/** A token's color as it is drawn over another's: a shade laid on a ground shows the ground through it. */
function colorOver(ground: string, token: string): number[] {
	const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('2D canvas context unavailable');
	const style = getComputedStyle(document.documentElement);
	for (const name of [ground, token]) {
		context.fillStyle = style.getPropertyValue(`--${name}`).trim();
		context.fillRect(0, 0, 1, 1);
	}
	return [...context.getImageData(0, 0, 1, 1).data].slice(0, CHANNELS);
}

describe('the text tokens', () => {
	afterEach(() => document.documentElement.classList.remove(DARK_CLASS));

	describe.each(THEMES)('in the %s theme', (theme) => {
		it.each(TEXT.flatMap((text) => SURFACES.map((surface) => [text, surface] as const)))(
			'%s reads on %s',
			(text, surface) => {
				document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
				expect(contrast(colorOf(text), colorOf(surface))).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
			},
		);

		// What is chosen or current is set in the text's own color: muted text is too faint on a well by day.
		it.each(WELL_GROUNDS)('fg reads on a well let into %s', (ground) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			expect(contrast(colorOf('fg'), colorOver(ground, 'well'))).toBeGreaterThanOrEqual(
				AA_TEXT_CONTRAST,
			);
		});
	});
});
