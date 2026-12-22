const DURATION = /^(\d*\.?\d+)(ms|s)$/;
const MS_PER_S = 1000;

/** A motion duration from the design tokens (`--duration-dwell`), in milliseconds: none where less motion is asked for. */
export function durationMs(token: string): number {
	const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
	const match = DURATION.exec(value);
	if (!match) throw new Error(`${token} is not a duration: "${value}"`);
	const amount = Number(match[1]);
	return match[2] === 's' ? amount * MS_PER_S : amount;
}
