// Motion read from the design tokens (tokens.css), for animations run from script: a duration a
// person who asked for reduced motion sees as nothing, since the tokens drop to 0 for them.

const MS_PER_S = 1000;

/** A `--duration-*` token as it applies now, in milliseconds. */
export function durationMs(
	token: `--duration-${string}`,
	root: Element = document.documentElement,
): number {
	const value = getComputedStyle(root).getPropertyValue(token).trim();
	const amount = Number.parseFloat(value);
	if (!Number.isFinite(amount)) return 0;
	return value.endsWith('ms') ? amount : amount * MS_PER_S;
}
