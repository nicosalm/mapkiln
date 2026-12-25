// Text must read on every surface it may lie on, in both themes (WCAG 2.2 AA): the tokens
// are checked against each other here, since no one component shows every pairing.
import { apart, lightOf, type Vision } from '@map/shared/color-vision';
import { afterEach, describe, expect, it } from 'vitest';
import { IDENTICON_COLORS, identiconGround } from '../account/identicon';
import { AA_CONTROL_CONTRAST, AA_TEXT_CONTRAST, contrast } from '../theme/contrast';
import './tokens.css';
import CSS from './tokens.css?raw';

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
/** The destructive button's face, at rest and under the pointer. */
const DESTRUCTIVE_FACES = ['danger-soft', 'danger-soft-hover'] as const;
/** What a filled button is filled with, at rest and under the pointer. */
const FILLED_FACES = ['accent', 'accent-hover', 'danger-text', 'danger-text-hover'] as const;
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

// Regression: four of the palette's colors lay outside sRGB, so they looked stronger on a screen
// with a wider range than on any other.
describe('the palette', () => {
	const DEGREES = Math.PI / 180;
	/** Rounding leaves a color at the edge of sRGB this far out at most. */
	const NEAR = 5e-4;
	const COLORS = [...CSS.matchAll(/--([\w-]+): oklch\(([\d.]+) ([\d.]+) ([\d.]+|none)\)/g)].map(
		([, token = '', lightness, chroma, hue]) => ({
			token,
			lightness: Number(lightness),
			chroma: Number(chroma),
			hue: hue === 'none' ? 0 : Number(hue),
		}),
	);

	it('holds the colors it is read for', () => {
		expect(COLORS.length).toBeGreaterThan(40);
	});

	it.each(COLORS)('looks the same on every screen: $token', ({ lightness, chroma, hue }) => {
		const light = lightOf([
			lightness,
			chroma * Math.cos(hue * DEGREES),
			chroma * Math.sin(hue * DEGREES),
		]);
		expect(Math.min(...light)).toBeGreaterThanOrEqual(-NEAR);
		expect(Math.max(...light)).toBeLessThanOrEqual(1 + NEAR);
	});
});

/** Where a color lies on the wheel, in degrees. */
function hueOf(color: readonly number[]): number {
	const [red = 0, green = 0, blue = 0] = color;
	const most = Math.max(red, green, blue);
	const span = most - Math.min(red, green, blue);
	expect(span, 'a grey has no hue').toBeGreaterThan(0);
	if (most === red) return (60 * (green - blue)) / span;
	if (most === green) return 120 + (60 * (blue - red)) / span;
	return 240 + (60 * (red - green)) / span;
}

function degreesApart(one: number, other: number): number {
	return Math.abs(((((one - other) % 360) + 540) % 360) - 180);
}

// Mixed by hue, a blue avatar stood on tan by day, and a teal one was blue by night.
describe('an identicon', () => {
	afterEach(() => document.documentElement.classList.remove(DARK_CLASS));
	const HUES = Array.from({ length: IDENTICON_COLORS }, (_, k) => `identicon-${k + 1}`);
	/** Two colors this near on the wheel are named alike. */
	const SAME_HUE_DEGREES = 15;
	/** Two people's colors look at least this far apart to each kind of vision. */
	const TELLS_PEOPLE_APART: Record<Vision, number> = {
		normal: 10,
		protan: 8,
		deutan: 8,
		tritan: 6,
	};
	const VISIONS = Object.keys(TELLS_PEOPLE_APART) as Vision[];

	it.each(HUES)('stands on a tint of its own color by day: %s', (token) => {
		const ground = laid([
			identiconGround(cssOf(token))
				.replace('var(--identicon-ground)', cssOf('identicon-ground'))
				.replace('var(--surface)', cssOf('surface')),
		]);
		expect(degreesApart(hueOf(ground), hueOf(colorOf(token)))).toBeLessThan(SAME_HUE_DEGREES);
	});

	// Regression: violet and blue were almost one color to a deuteranope, 2.3 apart by night.
	it.each(THEMES.flatMap((theme) => VISIONS.map((vision) => ({ theme, vision }))))(
		'has a color no other is taken for, in the $theme theme, to $vision vision',
		({ theme, vision }) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			const colors = HUES.map(colorOf);
			colors.forEach((one, k) => {
				colors.slice(k + 1).forEach((other, after) => {
					const pair = `${HUES[k]} and ${HUES[k + 1 + after]}`;
					expect(apart(vision, one, other), pair).toBeGreaterThanOrEqual(
						TELLS_PEOPLE_APART[vision],
					);
				});
			});
		},
	);

	it.each(HUES)('keeps its color by night: %s', (token) => {
		const day = hueOf(colorOf(token));
		document.documentElement.classList.add(DARK_CLASS);
		expect(degreesApart(hueOf(colorOf(token)), day)).toBeLessThan(SAME_HUE_DEGREES);
	});
});

// By day a switch that was off was fainter than a control that is unavailable.
describe('a switch that is off', () => {
	afterEach(() => document.documentElement.classList.remove(DARK_CLASS));
	/** Its groove: muted text's color laid this thick over the ground, as `switch.svelte` writes it. */
	const GROOVE_PERCENT = 75;

	it.each(THEMES.flatMap((theme) => WELL_GROUNDS.map((ground) => [ground, theme] as const)))(
		'shows on %s, and its thumb on it, in the %s theme',
		(ground, theme) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			const groove = tintOver(ground, 'fg-muted', GROOVE_PERCENT);
			expect(contrast(groove, colorOf(ground))).toBeGreaterThanOrEqual(AA_CONTROL_CONTRAST);
			expect(contrast(groove, colorOf('thumb'))).toBeGreaterThanOrEqual(AA_CONTROL_CONTRAST);
		},
	);
});

// The accent is an orange that is nearly red: a red beside it must lean the other way.
describe('danger', () => {
	afterEach(() => document.documentElement.classList.remove(DARK_CLASS));
	const TELLS_REDS_APART_DEGREES = 20;

	it.each(THEMES)('is not taken for the accent in the %s theme', (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		for (const red of ['danger', 'danger-text']) {
			expect(degreesApart(hueOf(colorOf(red)), hueOf(colorOf('accent'))), red).toBeGreaterThan(
				TELLS_REDS_APART_DEGREES,
			);
		}
	});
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

		it.each(FILLED_FACES)('the text of a filled button reads on %s', (face) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			expect(contrast(colorOf('fg-on-accent'), colorOf(face))).toBeGreaterThanOrEqual(
				AA_TEXT_CONTRAST,
			);
		});

		it.each(DESTRUCTIVE_GROUNDS)('danger text reads on a destructive button on %s', (ground) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			for (const token of DESTRUCTIVE_FACES) {
				const face = colorOver(ground, token);
				expect(contrast(colorOf('danger-text'), face), token).toBeGreaterThanOrEqual(
					AA_TEXT_CONTRAST,
				);
				// A thin red over the night's navy came out grey.
				const [red = 0, , blue = 0] = face;
				expect(red, token).toBeGreaterThan(blue);
			}
		});
	});
});
