// Contrast as WCAG 2.2 reckons it, for colors as red, green and blue of 255.

const CHANNEL_MAX = 255;
const HEX_RADIX = 16;
/** How sRGB's channels count toward relative luminance, and how a channel is made linear. */
const LUMINANCE_SHARES = [0.2126, 0.7152, 0.0722] as const;
const LINEAR_BELOW = 0.04045;
const LINEAR_SLOPE = 12.92;
const GAMMA_OFFSET = 0.055;
const GAMMA = 2.4;
/** What WCAG adds to each luminance of a contrast ratio, for the light a screen reflects. */
const FLARE = 0.05;

/** WCAG 2.2 AA, for text of ordinary size against what it lies on. */
export const AA_TEXT_CONTRAST = 4.5;
/** WCAG 2.2 AA, for what tells a control and its state against what that lies on. */
export const AA_CONTROL_CONTRAST = 3;

export type Rgb = readonly [number, number, number];

/** A color written `#rrggbb` as its channels. */
export function rgbOf(hex: string): Rgb {
	const channel = (at: number) => Number.parseInt(hex.slice(at, at + 2), HEX_RADIX);
	return [channel(1), channel(3), channel(5)];
}

/** Channels as `#rrggbb`, each rounded to a whole step. */
export function hexOf(color: readonly number[]): string {
	const digits = color.map((channel) => Math.round(channel).toString(HEX_RADIX).padStart(2, '0'));
	return `#${digits.join('')}`;
}

export function luminance(color: readonly number[]): number {
	return color.reduce((sum, channel, k) => {
		const share = channel / CHANNEL_MAX;
		const linear =
			share <= LINEAR_BELOW
				? share / LINEAR_SLOPE
				: ((share + GAMMA_OFFSET) / (1 + GAMMA_OFFSET)) ** GAMMA;
		return sum + linear * (LUMINANCE_SHARES[k] ?? 0);
	}, 0);
}

export function contrast(a: readonly number[], b: readonly number[]): number {
	const [darker = 0, lighter = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
	return (lighter + FLARE) / (darker + FLARE);
}
