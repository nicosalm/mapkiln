// How far apart two colors look, to full color vision and to each kind of color blindness. The
// distances are in OKLab, times 100: about 2 is barely visible.

type Triple = readonly [number, number, number];

/**
 * What each kind of color blindness makes of a color's linear red, green and blue, at full strength
 * (Machado, Oliveira and Fernandes, 2009).
 */
const SEEN = {
	normal: [
		[1, 0, 0],
		[0, 1, 0],
		[0, 0, 1],
	],
	protan: [
		[0.152286, 1.052583, -0.204868],
		[0.114503, 0.786281, 0.099216],
		[-0.003882, -0.048116, 1.051998],
	],
	deutan: [
		[0.367322, 0.860646, -0.227968],
		[0.280085, 0.672501, 0.047413],
		[-0.01182, 0.04294, 0.968881],
	],
	tritan: [
		[1.255528, -0.076749, -0.178779],
		[-0.078411, 0.930809, 0.147602],
		[0.004733, 0.691367, 0.3039],
	],
} as const satisfies Record<string, readonly Triple[]>;

export type Vision = keyof typeof SEEN;

const times = (rows: readonly Triple[], [a, b, c]: Triple): Triple => {
	const [x = 0, y = 0, z = 0] = rows.map(([p, q, r]) => p * a + q * b + r * c);
	return [x, y, z];
};
const each = ([a, b, c]: Triple, change: (value: number) => number): Triple => [
	change(a),
	change(b),
	change(c),
];

const TO_CONES: readonly Triple[] = [
	[0.4122214708, 0.5363325363, 0.0514459929],
	[0.2119034982, 0.6806995451, 0.1073969566],
	[0.0883024619, 0.2817188376, 0.6299787005],
];
const TO_OKLAB: readonly Triple[] = [
	[0.2104542553, 0.793617785, -0.0040720468],
	[1.9779984951, -2.428592205, 0.4505937099],
	[0.0259040371, 0.7827717662, -0.808675766],
];
const FROM_OKLAB: readonly Triple[] = [
	[1, 0.3963377774, 0.2158037573],
	[1, -0.1055613458, -0.0638541728],
	[1, -0.0894841775, -1.291485548],
];
const FROM_CONES: readonly Triple[] = [
	[4.0767416621, -3.3077115913, 0.2309699292],
	[-1.2684380046, 2.6097574011, -0.3413193965],
	[-0.0041960863, -0.7034186147, 1.707614701],
];

/** An sRGB channel of 255 as linear light, from 0 to 1. */
function linear(channel: number): number {
	const share = channel / 255;
	return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
}

/** A color of red, green and blue of 255, in OKLab, as that vision sees it. */
function seen(vision: Vision, [red = 0, green = 0, blue = 0]: readonly number[]): Triple {
	const light = times(SEEN[vision], each([red, green, blue], linear));
	const inRange = each(light, (value) => Math.min(1, Math.max(0, value)));
	return times(TO_OKLAB, each(times(TO_CONES, inRange), Math.cbrt));
}

/** How far apart two colors look to that vision. */
export function apart(vision: Vision, one: readonly number[], other: readonly number[]): number {
	const [a, b] = [seen(vision, one), seen(vision, other)];
	return 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** An OKLab color's red, green and blue as linear light: outside 0 to 1 where sRGB does not hold it. */
export function lightOf(oklab: Triple): Triple {
	return times(
		FROM_CONES,
		each(times(FROM_OKLAB, oklab), (value) => value ** 3),
	);
}
