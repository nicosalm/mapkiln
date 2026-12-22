// The input tests of a whole derive start from: the fixture sheet in ink, with the fantasy pack.
import { fantasyPack, inkStyle } from '@map/packs';
import type { AreaOp } from './areas';
import type { DeriveInput, EngineCaches } from './derive';
import { FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from './fixtures';
import { circle, op } from './test-fixtures';

export const view = { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM };
const base = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack };
const CANDIDATE_CORRIDOR_M = 60_000;

export function input(layers: Partial<DeriveInput['layers']>): DeriveInput {
	return { ...base, layers: { surface: [], relief: [], cover: [], political: [], ...layers } };
}

/**
 * A world as the engine's worker gets it: a copy of what the page posted, with the faces the
 * worker read for itself.
 */
export function asSent(input: DeriveInput): DeriveInput {
	const { faces, ...posted } = input;
	return { ...structuredClone(posted), ...(faces ? { faces } : {}) };
}

export function areaOp(cx: number, cy: number, radius: number, value: string | null): AreaOp {
	return { ...op(circle(cx, cy, radius)), value, corridorM: CANDIDATE_CORRIDOR_M };
}

/** Whether a value holds others by name, as a cache holds its parts: not a list, a map or a set of them. */
function holdsByName(value: unknown): value is object {
	return (
		typeof value === 'object' &&
		value !== null &&
		!Array.isArray(value) &&
		!ArrayBuffer.isView(value) &&
		!(value instanceof Map) &&
		!(value instanceof Set)
	);
}

/**
 * Every number the caches hold, by where it is held: each stage's count of the work it has
 * done is among them. Two derives that do the same work leave them equal.
 */
export function cacheNumbers(caches: EngineCaches): Record<string, number> {
	const numbers: Record<string, number> = {};
	// What holds itself is read once on its way down: what two parts share is read under both.
	const within = new Set<object>();
	const gather = (held: object, path: string) => {
		if (within.has(held)) return;
		within.add(held);
		for (const [name, value] of Object.entries(held)) {
			if (typeof value === 'number') numbers[`${path}${name}`] = value;
			else if (holdsByName(value)) gather(value, `${path}${name}.`);
		}
		within.delete(held);
	};
	gather(caches, '');
	return numbers;
}
