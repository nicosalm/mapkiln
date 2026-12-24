// Text must read on every surface it may lie on, in both themes (WCAG 2.2 AA): the tokens
// are checked against each other here, since no one component shows every pairing.
import { afterEach, describe, expect, it } from 'vitest';
import { AA_TEXT_CONTRAST, contrast } from '../theme/contrast';
import './tokens.css';

const DARK_CLASS = 'dark';
const THEMES = ['light', DARK_CLASS] as const;
const TEXT = ['fg', 'fg-muted', 'danger-text'] as const;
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
/** A white with more than this between its strongest channel and its weakest, of 255, reads as cream. */
const MOST_TINGE = 6;
/** What a well may be let into: it is the surface's own darker step by day, and a shade laid over it by night. */
const WELL_GROUNDS = ['surface', 'surface-sunken', 'surface-raised', 'overlay'] as const;
/**
 * The destructive button's face, at rest and under the pointer: the danger text's own color laid
 * thin over the ground, as `button.svelte` and the menu's destructive item write it.
 */
const DESTRUCTIVE_TINT_PERCENTS = { light: [10, 20], [DARK_CLASS]: [10, 15] } as const;
/** What a destructive button or menu item lies on: a page, a card, a dialog, a menu. */
const DESTRUCTIVE_GROUNDS = ['surface', 'surface-raised', 'overlay'] as const;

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

/** Colors as they are drawn one over another: a shade laid on a ground shows the ground through it. */
function laid(colors: readonly string[]): number[] {
	const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('2D canvas context unavailable');
	for (const css of colors) {
		context.fillStyle = css;
		context.fillRect(0, 0, 1, 1);
	}
	return [...context.getImageData(0, 0, 1, 1).data].slice(0, CHANNELS);
}

function cssOf(token: string): string {
	return getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
}

function colorOver(ground: string, token: string): number[] {
	return laid([cssOf(ground), cssOf(token)]);
}

/** A token laid over a ground at a share of its strength, mixed as Tailwind mixes `bg-token/10`. */
function tintOver(ground: string, token: string, percent: number): number[] {
	return laid([cssOf(ground), `color-mix(in oklab, ${cssOf(token)} ${percent}%, transparent)`]);
}

// The surfaces were cream until 2026-12-23, and yellowed the interface round every map.
describe('the surfaces by day', () => {
	it.each([...SURFACES, 'well'])(
		'%s is a white or a grey, with next to no color in it',
		(surface) => {
			const color = colorOf(surface);
			expect(Math.max(...color) - Math.min(...color)).toBeLessThanOrEqual(MOST_TINGE);
		},
	);
});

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

		it.each(DESTRUCTIVE_GROUNDS)('danger text reads on a destructive button on %s', (ground) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			for (const percent of DESTRUCTIVE_TINT_PERCENTS[theme]) {
				const face = tintOver(ground, 'danger-text', percent);
				expect(contrast(colorOf('danger-text'), face), `${percent}%`).toBeGreaterThanOrEqual(
					AA_TEXT_CONTRAST,
				);
			}
		});
	});
});
