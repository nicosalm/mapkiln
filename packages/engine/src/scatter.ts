// Hierarchical, cell-hashed scatter (DATA_MODEL §4.6). Level k divides the world into square
// cells 2^k meters wide, anchored at the origin. Each cell holds one point: the point of its
// parent cell if that point falls inside it, otherwise its own hashed position. So every
// point of a coarse level is also a point of every finer level, IDs are stable (the level and
// cell where a point originates), and each point depends only on its own cells: scatter is
// local and identical however the world is tiled.
//
// Density varies smoothly: a point is kept where the desired spacing is at most its origin
// cell's size, dithered by its hash. Points from coarse levels survive at low densities, so
// thinning out never shifts the points that remain.
import type { Bounds } from '@map/scene';
import { hash2, toUnit } from '@map/shared';

/** Cells at the top level are larger than any world, so the hierarchy has one root per area. */
const TOP_LEVEL = 25;
/** Points stay this far inside their cell, so neighbors in adjacent cells rarely touch. */
const JITTER_INSET = 0.15;
const LEVEL_SALT = 0x9e3779b1;
const DITHER_SALT = 0x85ebca77;
const VARIATION_SALT = 0x27d4eb2f;
const UINT32_RANGE = 2 ** 32;

export interface ScatterPoint {
	x: number;
	y: number;
	/** Stable id: origin level and cell. */
	id: string;
	/** Uniform in [0, 1), fixed per point: see `variations`. */
	hash: number;
}

export function cellSize(level: number): number {
	return 2 ** level;
}

/** The finest level whose cells are no larger than `spacingM`. */
export function finestLevel(spacingM: number): number {
	let level = 0;
	while (level < TOP_LEVEL && cellSize(level + 1) <= spacingM) level++;
	return level;
}

function ownPosition(level: number, i: number, j: number, seed: number): [number, number] {
	const size = cellSize(level);
	const salt = seed ^ Math.imul(level + 1, LEVEL_SALT);
	const span = 1 - JITTER_INSET * 2;
	return [
		(i + JITTER_INSET + span * toUnit(hash2(i, j, salt))) * size,
		(j + JITTER_INSET + span * toUnit(hash2(j, i, salt ^ DITHER_SALT))) * size,
	];
}

function dither(level: number, i: number, j: number, seed: number): number {
	return toUnit(hash2(i, j, seed ^ Math.imul(level + 1, LEVEL_SALT) ^ LEVEL_SALT));
}

/** Points of every cell at one level over a block of cells, with where each originated. */
interface LevelBlock {
	level: number;
	i0: number;
	j0: number;
	width: number;
	height: number;
	x: Float64Array;
	y: Float64Array;
	originLevel: Uint8Array;
	originI: Int32Array;
	originJ: Int32Array;
}

function block(level: number, bounds: Bounds): LevelBlock {
	const size = cellSize(level);
	const i0 = Math.floor(bounds.minX / size);
	const j0 = Math.floor(bounds.minY / size);
	const width = Math.max(1, Math.ceil(bounds.maxX / size) - i0);
	const height = Math.max(1, Math.ceil(bounds.maxY / size) - j0);
	const count = width * height;
	return {
		level,
		i0,
		j0,
		width,
		height,
		x: new Float64Array(count),
		y: new Float64Array(count),
		originLevel: new Uint8Array(count),
		originI: new Int32Array(count),
		originJ: new Int32Array(count),
	};
}

/**
 * Resolves cells level by level from the root down: each cell keeps its parent's point when
 * that point falls inside it, otherwise takes its own.
 */
function resolveLevels(finest: number, bounds: Bounds, seed: number): LevelBlock {
	let parent: LevelBlock | undefined;
	for (let level = TOP_LEVEL; level >= finest; level--) {
		const current = block(level, bounds);
		const size = cellSize(level);
		for (let row = 0; row < current.height; row++) {
			const j = current.j0 + row;
			for (let col = 0; col < current.width; col++) {
				const i = current.i0 + col;
				const k = row * current.width + col;
				if (parent) {
					const p =
						(Math.floor(j / 2) - parent.j0) * parent.width + (Math.floor(i / 2) - parent.i0);
					const px = parent.x[p] ?? 0;
					const py = parent.y[p] ?? 0;
					if (px >= i * size && px < (i + 1) * size && py >= j * size && py < (j + 1) * size) {
						current.x[k] = px;
						current.y[k] = py;
						current.originLevel[k] = parent.originLevel[p] ?? 0;
						current.originI[k] = parent.originI[p] ?? 0;
						current.originJ[k] = parent.originJ[p] ?? 0;
						continue;
					}
				}
				const [x, y] = ownPosition(level, i, j, seed);
				current.x[k] = x;
				current.y[k] = y;
				current.originLevel[k] = level;
				current.originI[k] = i;
				current.originJ[k] = j;
			}
		}
		parent = current;
	}
	return parent as LevelBlock;
}

export interface ScatterSpec {
	/** Smallest spacing anywhere, in meters: sets the finest level. */
	finestSpacingM: number;
	/** Desired spacing at a point in meters; Infinity leaves it empty. */
	spacingAt: (x: number, y: number) => number;
	seed: number;
}

/** Points inside `bounds`, which should align with the finest level's cells. */
export function scatter(bounds: Bounds, spec: ScatterSpec): ScatterPoint[] {
	const cells = resolveLevels(finestLevel(spec.finestSpacingM), bounds, spec.seed);
	const points: ScatterPoint[] = [];
	for (let k = 0; k < cells.x.length; k++) {
		const x = cells.x[k] ?? 0;
		const y = cells.y[k] ?? 0;
		if (x < bounds.minX || x >= bounds.maxX || y < bounds.minY || y >= bounds.maxY) continue;
		const level = cells.originLevel[k] ?? 0;
		const i = cells.originI[k] ?? 0;
		const j = cells.originJ[k] ?? 0;
		const hash = dither(level, i, j, spec.seed);
		const keptUpTo = cellSize(level) * (1 + hash);
		// No spacing is finer than the finest: a point too fine even for that is dropped without
		// asking for its own, which is most points of the finest levels.
		if (spec.finestSpacingM > keptUpTo) continue;
		const spacing = spec.spacingAt(x, y);
		if (!Number.isFinite(spacing) || spacing > keptUpTo) continue;
		points.push({ x, y, id: `${level}:${i}:${j}`, hash });
	}
	return points;
}

/** The level and cell a point originates in, read from its id; nothing for an id of no point. */
function originOf(id: string): { level: number; i: number; j: number } | undefined {
	const parts = id.split(':');
	if (parts.length !== 3) return undefined;
	const [level, i, j] = parts.map(Number);
	if (level === undefined || i === undefined || j === undefined) return undefined;
	const whole = [level, i, j].every(Number.isSafeInteger);
	return whole && level >= 0 && level <= TOP_LEVEL ? { level, i, j } : undefined;
}

/** Where the point of an id would stand, were it a point of the scatter: its own cell's position. */
export function sitePosition(id: string, seed: number): { x: number; y: number } | undefined {
	const origin = originOf(id);
	if (!origin) return undefined;
	const [x, y] = ownPosition(origin.level, origin.i, origin.j, seed);
	return { x, y };
}

/**
 * The point of the scatter with an id, as `scatter` gives it over any bounds that hold it, or
 * nothing where the scatter has no such point: a coarser point falls in its cell, or the
 * spacing wanted where it stands drops it.
 */
export function siteOf(id: string, spec: ScatterSpec): ScatterPoint | undefined {
	const origin = originOf(id);
	if (!origin || origin.level < finestLevel(spec.finestSpacingM)) return undefined;
	const { level, i, j } = origin;
	const inCell = (x: number, y: number, at: number, ci: number, cj: number) => {
		const size = cellSize(at);
		return x >= ci * size && x < (ci + 1) * size && y >= cj * size && y < (cj + 1) * size;
	};
	// The cells holding it, from the root down, each keeping the point above it that falls inside.
	let [px, py] = [Number.NaN, Number.NaN];
	for (let up = TOP_LEVEL; up > level; up--) {
		const span = 2 ** (up - level);
		const ci = Math.floor(i / span);
		const cj = Math.floor(j / span);
		if (!inCell(px, py, up, ci, cj)) [px, py] = ownPosition(up, ci, cj, spec.seed);
	}
	if (inCell(px, py, level, i, j)) return undefined;
	const [x, y] = ownPosition(level, i, j, spec.seed);
	const hash = dither(level, i, j, spec.seed);
	const keptUpTo = cellSize(level) * (1 + hash);
	if (spec.finestSpacingM > keptUpTo) return undefined;
	const spacing = spec.spacingAt(x, y);
	if (!Number.isFinite(spacing) || spacing > keptUpTo) return undefined;
	return { x, y, id, hash };
}

/** Independent uniforms in [0, 1) derived from one point's hash: its size, turn and so on. */
export function variations(hash: number, count: number): number[] {
	const key = Math.floor(hash * UINT32_RANGE) | 0;
	return Array.from({ length: count }, (_, k) => toUnit(hash2(key, k, VARIATION_SALT)));
}
