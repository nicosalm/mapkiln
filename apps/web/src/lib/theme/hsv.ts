// A color by its hue in degrees and its saturation and brightness from 0 to 1, as a picker moves it, and
// back to its hex code.
export interface Hsv {
	h: number;
	s: number;
	v: number;
}

const BYTE = 255;
const SIXTH_DEG = 60;
const WHOLE_CODE = /^#?[0-9a-f]{6}$/i;
const CODE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Whether a hex code is written out whole, so that no more of it is to come. */
export const isWholeCode = (words: string): boolean => WHOLE_CODE.test(words.trim());

/** A hex code as it is kept, "#rrggbb", from one as people write it: with its sign or not, long or short. */
export function hexCode(words: string): `#${string}` | undefined {
	const digits = CODE.exec(words.trim())?.[1]?.toLowerCase();
	if (!digits) return undefined;
	return `#${digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits}`;
}

export function hsvOfHex(hex: string): Hsv {
	const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / BYTE) as [
		number,
		number,
		number,
	];
	const v = Math.max(r, g, b);
	const spread = v - Math.min(r, g, b);
	if (spread === 0) return { h: 0, s: 0, v };
	const sixth = v === r ? (g - b) / spread : v === g ? 2 + (b - r) / spread : 4 + (r - g) / spread;
	return { h: ((sixth + 6) % 6) * SIXTH_DEG, s: spread / v, v };
}

export function hexOfHsv({ h, s, v }: Hsv): `#${string}` {
	const channel = (offset: number) => {
		const k = (offset + h / SIXTH_DEG) % 6;
		const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
		return Math.round(value * BYTE)
			.toString(16)
			.padStart(2, '0');
	};
	return `#${channel(5)}${channel(3)}${channel(1)}`;
}
