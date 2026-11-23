// Math.sin and Math.cos are implementation-approximated, so results can differ between
// JavaScript engines. This version uses only +, *, / and Math.round, which IEEE 754 rounds
// identically everywhere, so geometry built from angles is the same in every browser.

const QUARTER_TURN = Math.PI / 2;
/** Enough Taylor terms to stay within ~1e-15 of the true value on [-π/4, π/4]. */
const TAYLOR_TERMS = 9;
const QUADRANTS = 4;

function factorial(n: number): number {
	let product = 1;
	for (let k = 2; k <= n; k++) product *= k;
	return product;
}

const SIN_COEFFICIENTS = Array.from(
	{ length: TAYLOR_TERMS },
	(_, k) => (k % 2 === 0 ? 1 : -1) / factorial(2 * k + 1),
);
const COS_COEFFICIENTS = Array.from(
	{ length: TAYLOR_TERMS },
	(_, k) => (k % 2 === 0 ? 1 : -1) / factorial(2 * k),
);

function series(coefficients: readonly number[], squared: number): number {
	let sum = 0;
	for (let k = coefficients.length - 1; k >= 0; k--) sum = sum * squared + (coefficients[k] ?? 0);
	return sum;
}

/** `[cos, sin]` of an angle in radians, bit-identical across JavaScript engines. */
export function cosSin(radians: number): [number, number] {
	const quadrant = Math.round(radians / QUARTER_TURN);
	const r = radians - quadrant * QUARTER_TURN;
	const squared = r * r;
	const sin = r * series(SIN_COEFFICIENTS, squared);
	const cos = series(COS_COEFFICIENTS, squared);
	switch (((quadrant % QUADRANTS) + QUADRANTS) % QUADRANTS) {
		case 1:
			return [-sin, cos];
		case 2:
			return [-cos, -sin];
		case 3:
			return [sin, -cos];
		default:
			return [cos, sin];
	}
}
