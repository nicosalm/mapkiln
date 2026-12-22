// The single bridge from CSS semantic tokens to the canvas. Pixi cannot parse oklch(),
// so each token is resolved by painting it once and reading back sRGB bytes.

export const CANVAS_TOKEN_NAMES = [
	'surface-sunken',
	'fg',
	'fg-muted',
	'selection',
	'snap-target',
	'focus-ring',
	'danger',
	'grid',
] as const;

export type CanvasTokenName = (typeof CANVAS_TOKEN_NAMES)[number];

export interface Rgba {
	r: number;
	g: number;
	b: number;
	a: number;
}

export type CanvasTokens = Record<CanvasTokenName, Rgba>;

const CHANNEL_MAX = 255;
const PROBE_SIZE = 1;
const RED_SHIFT = 16;
const GREEN_SHIFT = 8;

function resolveColor(context: OffscreenCanvasRenderingContext2D, css: string): Rgba {
	context.clearRect(0, 0, PROBE_SIZE, PROBE_SIZE);
	context.fillStyle = css;
	context.fillRect(0, 0, PROBE_SIZE, PROBE_SIZE);
	const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, PROBE_SIZE, PROBE_SIZE).data;
	return { r, g, b, a: a / CHANNEL_MAX };
}

export function readCanvasTokens(root: Element = document.documentElement): CanvasTokens {
	const context = new OffscreenCanvas(PROBE_SIZE, PROBE_SIZE).getContext('2d', {
		willReadFrequently: true,
	});
	if (!context) throw new Error('2D canvas context unavailable');
	const style = getComputedStyle(root);
	const entries = CANVAS_TOKEN_NAMES.map(
		(name) => [name, resolveColor(context, style.getPropertyValue(`--${name}`).trim())] as const,
	);
	return Object.fromEntries(entries) as CanvasTokens;
}

const MS_PER_S = 1_000;

/** How long a motion token lasts now, in milliseconds: nothing where less motion is asked for. */
export function readDurationMs(
	name: 'duration-base',
	root: Element = document.documentElement,
): number {
	const value = getComputedStyle(root).getPropertyValue(`--${name}`).trim();
	const amount = Number.parseFloat(value) || 0;
	return value.endsWith('ms') ? amount : amount * MS_PER_S;
}

export function toHex({ r, g, b }: Rgba): number {
	return (r << RED_SHIFT) | (g << GREEN_SHIFT) | b;
}

const HEX = 16;
const HEX_DIGITS = 6;

/** A token's color as `#rrggbb`, as a palette's are written. */
export function toCss(color: Rgba): string {
	return `#${toHex(color).toString(HEX).padStart(HEX_DIGITS, '0')}`;
}
