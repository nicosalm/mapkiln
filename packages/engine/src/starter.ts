// A starter continent (PLAN D94): what a new world may begin with. Its strokes are set out by
// rule from the world's seed (a mainland of lobes along a spine, peninsulas, bays, lakes,
// islands alone and in groups, a range with hills at its ends, forest to its windward) and painted as a person
// paints them, so the engine makes of them what it makes of anyone's. Pure: the same extent,
// seed and rules give the same strokes in every browser.
import {
	type ClassId,
	type Span,
	type StarterClasses,
	type StarterGenerator,
	watercourseGenerator,
} from '@map/packs';
import type { Bounds } from '@map/scene';
import { cosSin } from '@map/shared';
import type { AreaOp } from './areas';
import { distance } from './geometry';
import { SeededRandom } from './random';
import { type StrokeSample, strokeOutline } from './stroke';
import type { SurfaceOp, SurfaceValue } from './surface';

/** A starter continent's strokes, by the layer each is painted on, in the order they are painted. */
export interface StarterLayers {
	surface: SurfaceOp[];
	relief: AreaOp[];
	cover: AreaOp[];
}

type Point = readonly [x: number, y: number];
/** A way to go, one unit long. */
type Heading = readonly [x: number, y: number];
/** A round piece of ground: of the land a stroke covers, or of water a stroke must keep off. */
interface Disc {
	x: number;
	y: number;
	radius: number;
}
/** The two sides of the spine. */
type Side = 1 | -1;
/** How hard the brush is pressed along a stroke, from its start (0) to its end (1): harder paints broader. */
type Pressure = (along: number) => number;

const STEPS_PER_SEGMENT = 8;
const HALF = 0.5;
const QUARTER_TURN = Math.PI / 2;
const FULL_TURN = Math.PI * 2;
const DEGREES_PER_TURN = 360;
/** A place for a stroke is looked for this many times before the stroke is left out. */
const PLACING_TRIES = 60;
/** The discs a stroke is kept as lie this share of their radius apart along it. */
const DISC_SPACING_OF_RADIUS = 0.5;
/** A stroke is kept in no more points than this: enough for its turns, light in the document. */
const STROKE_POINTS = 7;
/** A stretch of a line is painted where this many of its points in a row may be. */
const RUN_POINTS = 3;
/** A stroke that wanders is drawn through this many points, turning by up to this much at each. */
const WANDER_POINTS = 4;
const WANDER_RAD = 0.6;
/** A peninsula leaves the spine at up to this much off square, and a spur its range. */
const SWAY_RAD = 0.5;
/** The brush's pressure where it is neither pressed nor lifted. */
const EVEN_PRESSURE = 0.5;
/** A stroke that thins to its end: a peninsula to its point, hills away from their range. */
const TAPER = { from: 0.9, to: 0.1 };
/** A stroke that is broadest in its middle: a range, a forest. */
const SWELL = { ends: 0.15, middle: 0.95 };

const even: Pressure = () => EVEN_PRESSURE;
const tapering: Pressure = (along) => TAPER.from + (TAPER.to - TAPER.from) * along;
/** Broadest halfway: a parabola through the ends' pressure and the middle's. */
const swelling: Pressure = (along) =>
	SWELL.ends + (SWELL.middle - SWELL.ends) * 4 * along * (1 - along);

const turned = ([x, y]: Heading, radians: number): Heading => {
	const [cos, sin] = cosSin(radians);
	return [x * cos - y * sin, x * sin + y * cos];
};

const apart = (a: Point, b: Point) => distance(a[0] - b[0], a[1] - b[1]);

/** The way from one point to another; none between two points in one place. */
function toward(from: Point, to: Point): Heading | undefined {
	const far = apart(from, to);
	return far > 0 ? [(to[0] - from[0]) / far, (to[1] - from[1]) / far] : undefined;
}

/** The points of a line with `steps` to each of its stretches. */
function densified(points: readonly Point[], steps = STEPS_PER_SEGMENT): Point[] {
	const dense: Point[] = [];
	for (let i = 0; i + 1 < points.length; i++) {
		const [ax, ay] = points[i] as Point;
		const [bx, by] = points[i + 1] as Point;
		for (let s = 0; s < steps; s++) {
			const t = s / steps;
			dense.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
		}
	}
	const last = points.at(-1);
	if (last) dense.push(last);
	return dense;
}

function lengthOf(points: readonly Point[]): number {
	let length = 0;
	for (let i = 0; i + 1 < points.length; i++) {
		length += apart(points[i] as Point, points[i + 1] as Point);
	}
	return length;
}

/** A line as discs of a radius along it, close enough together to cover it. */
function discsAlong(line: readonly Point[], radius: number): Disc[] {
	const stretches = Math.max(1, line.length - 1);
	const steps = Math.ceil(lengthOf(line) / (radius * DISC_SPACING_OF_RADIUS) / stretches);
	return densified(line, Math.max(1, steps)).map(([x, y]) => ({ x, y, radius }));
}

/** The point of a line nearest a point, where the line has any. */
function nearestOf(line: readonly Point[], to: Point): Point | undefined {
	let nearest: Point | undefined;
	for (const point of line) {
		if (!nearest || apart(point, to) < apart(nearest, to)) nearest = point;
	}
	return nearest;
}

/** A run of points in no more points than a stroke keeps. */
function thinned(run: readonly Point[]): Point[] {
	if (run.length <= STROKE_POINTS) return [...run];
	const stride = (run.length - 1) / (STROKE_POINTS - 1);
	return Array.from({ length: STROKE_POINTS }, (_, k) => run[Math.round(k * stride)] as Point);
}

/** The stretches of a line whose points pass a test, each long enough to paint, longest first. */
function runsOf(line: readonly Point[], keep: (point: Point) => boolean): Point[][] {
	const runs: Point[][] = [];
	let run: Point[] = [];
	for (const point of line) {
		if (keep(point)) {
			run.push(point);
		} else {
			if (run.length >= RUN_POINTS) runs.push(run);
			run = [];
		}
	}
	if (run.length >= RUN_POINTS) runs.push(run);
	return runs.toSorted((a, b) => b.length - a.length).map(thinned);
}

/**
 * A starter continent for a world of this extent, from its seed: strokes of land, relief and
 * cover in the classes the pack names, all inside the world with room to spare.
 */
export function starterContinent(
	extent: Bounds,
	seed: number,
	rules: StarterGenerator,
	classes: StarterClasses,
): StarterLayers {
	const random = new SeededRandom(seed);
	const width = extent.maxX - extent.minX;
	const height = extent.maxY - extent.minY;
	const side = Math.min(width, height);
	const middle: Point = [(extent.minX + extent.maxX) * HALF, (extent.minY + extent.maxY) * HALF];
	const of = (share: number) => share * side;
	const drawn = (span: Span) => of(random.between(span.least, span.most));
	const counted = (span: Span) => Math.round(random.between(span.least, span.most));
	const eitherSide = (): Side => (random.next() < HALF ? 1 : -1);
	const anyWay = (): Heading => cosSin(random.between(0, FULL_TURN));
	const margin = of(rules.marginOfSide);
	/** Whether a brush at each of a line's points lies inside the world, clear of its edge. */
	const inWorld = (line: readonly Point[], brush: number) =>
		line.every(
			([x, y]) =>
				x - brush * HALF >= extent.minX + margin &&
				x + brush * HALF <= extent.maxX - margin &&
				y - brush * HALF >= extent.minY + margin &&
				y + brush * HALF <= extent.maxY - margin,
		);
	/** A line from a point, one way to begin with, that turns a little at each of its points. */
	const wandering = (from: Point, heading: Heading, length: number): Point[] => {
		const line: Point[] = [from];
		const stride = length / (WANDER_POINTS - 1);
		let way = heading;
		for (let k = 1; k < WANDER_POINTS; k++) {
			const [x, y] = line[k - 1] as Point;
			line.push([x + way[0] * stride, y + way[1] * stride]);
			way = turned(way, random.between(-WANDER_RAD, WANDER_RAD));
		}
		return line;
	};

	const layers: StarterLayers = { surface: [], relief: [], cover: [] };
	let painted = 0;
	const stroke = (line: readonly Point[], brush: number, pressure: Pressure) => {
		const dense = densified(line);
		const last = Math.max(1, dense.length - 1);
		const samples: StrokeSample[] = dense.map(([x, y], k) => ({
			x,
			y,
			pressure: pressure(k / last),
		}));
		painted += 1;
		return {
			id: `starter_${painted}`,
			// A stroke that comes back on itself is still a stroke: none of these is an outline to
			// fill. Its outline goes to the fold as it is, which paints it by the nonzero rule.
			shape: [strokeOutline(samples, { diameterM: brush, pressureSensitive: pressure !== even })],
			corridorM: Math.min(brush * rules.corridorOfBrush, of(rules.corridorMostOfSide)),
			roughness: 1,
		};
	};
	const surface = (line: readonly Point[], brush: number, value: SurfaceValue, pressure = even) =>
		layers.surface.push({ ...stroke(line, brush, pressure), value });
	const mainland: Disc[] = [];
	const land = (line: readonly Point[], brush: number, pressure = even) => {
		surface(line, brush, 'land', pressure);
		mainland.push(...discsAlong(line, brush * HALF));
	};
	/** How far inside the mainland a point lies; less than nothing outside it. */
	const depth = ([x, y]: Point) => {
		let deepest = Number.NEGATIVE_INFINITY;
		for (const disc of mainland) {
			deepest = Math.max(deepest, disc.radius - distance(disc.x - x, disc.y - y));
		}
		return deepest;
	};
	const waters: Disc[] = [];
	const water = (line: readonly Point[], brush: number) => {
		surface(line, brush, 'water');
		waters.push(...discsAlong(line, brush * HALF));
	};
	/** Whether a brush at a point keeps off the water painted into the mainland. */
	const offWater = ([x, y]: Point, reach: number) =>
		waters.every((disc) => distance(disc.x - x, disc.y - y) > disc.radius + reach);

	// The spine runs along the world's longer side. It is set in the world's middle and, where
	// its turns took it too far across, drawn in toward its own middle line.
	const level = width >= height ? 0 : QUARTER_TURN;
	const tilt = level + random.between(-rules.spine.tiltRad, rules.spine.tiltRad);
	const stretch = drawn(rules.spine.lengthOfSide) / rules.spine.stretches;
	const turns: [number, number][] = [[0, 0]];
	for (let k = 0; k < rules.spine.stretches; k++) {
		const [cos, sin] = cosSin(tilt + random.between(-rules.spine.turnRad, rules.spine.turnRad));
		const [x, y] = turns[k] as Point;
		turns.push([x + cos * stretch, y + sin * stretch]);
	}
	const lobeReach = of(rules.lobe.brushOfSide.most) * (HALF + rules.lobe.offsetOfBrush);
	const fit = (axis: 0 | 1, room: number) => {
		const values = turns.map((turn) => turn[axis]);
		const [least, most] = [Math.min(...values), Math.max(...values)];
		const scale = most - least > room ? room / (most - least) : 1;
		const centre = (least + most) * HALF;
		for (const turn of turns) turn[axis] = middle[axis] + (turn[axis] - centre) * scale;
	};
	fit(0, width - 2 * (margin + lobeReach));
	fit(1, height - 2 * (margin + lobeReach));
	const spine: readonly Point[] = turns;
	const along: Heading = cosSin(tilt);
	/** The way across the spine, to one side of it. */
	const across = (to: Side): Heading => [-along[1] * to, along[0] * to];

	// The mainland: a broad stroke at each turn of the spine, and one from each to the next.
	const lobes: Disc[] = [];
	for (const [x, y] of spine) {
		const brush = drawn(rules.lobe.brushOfSide);
		const off = anyWay();
		const offBy = random.next() * rules.lobe.offsetOfBrush * brush;
		const out = anyWay();
		const outBy = random.next() * rules.lobe.stretchOfBrush * brush * HALF;
		const [cx, cy] = [x + off[0] * offBy, y + off[1] * offBy];
		const line: Point[] = [
			[cx - out[0] * outBy, cy - out[1] * outBy],
			[cx + out[0] * outBy, cy + out[1] * outBy],
		];
		// A lobe that would reach the world's edge is painted at its turn of the spine, as it is.
		const kept = inWorld(line, brush) ? line : [[x, y] as Point, [x, y] as Point];
		land(kept, brush);
		lobes.push({
			x: (kept[0] as Point)[0] * HALF + (kept[1] as Point)[0] * HALF,
			y: (kept[0] as Point)[1] * HALF + (kept[1] as Point)[1] * HALF,
			radius: brush * HALF,
		});
	}
	const necks: { line: Point[]; brush: number }[] = [];
	for (let k = 0; k + 1 < lobes.length; k++) {
		const [from, to] = [lobes[k] as Disc, lobes[k + 1] as Disc];
		const neck = {
			line: [[from.x, from.y] as Point, [to.x, to.y] as Point],
			brush: drawn(rules.neckBrushOfSide),
		};
		land(neck.line, neck.brush);
		necks.push(neck);
	}
	const anyLobe = () => lobes[Math.floor(random.next() * lobes.length)];

	// The range keeps to one side of the spine, and the lake lies on the other.
	const rangeSide = eitherSide();
	const lakeSide: Side = rangeSide === 1 ? -1 : 1;

	// Peninsulas, each from a lobe of its own out to the sea on one side of the spine, thinning to a point.
	const rooted = new Set<string>();
	const peninsulas = counted(rules.peninsulas.count);
	for (let made = 0, tries = 0; made < peninsulas && tries < PLACING_TRIES; tries++) {
		const index = Math.floor(random.next() * lobes.length);
		const lobe = lobes[index];
		const to = eitherSide();
		const root = `${index}:${to}`;
		if (!lobe || rooted.has(root)) continue;
		const brush = drawn(rules.peninsulas.brushOfSide);
		const out = turned(across(to), random.between(-SWAY_RAD, SWAY_RAD));
		const from: Point = [
			lobe.x + out[0] * lobe.radius * HALF,
			lobe.y + out[1] * lobe.radius * HALF,
		];
		const line = wandering(from, out, lobe.radius * HALF + drawn(rules.peninsulas.lengthOfSide));
		if (!inWorld(line, brush)) continue;
		rooted.add(root);
		land(line, brush, tapering);
		made += 1;
	}

	// Bays, each painted into a neck's coast toward the spine, on the side the range leaves free.
	const bays = counted(rules.bays.count);
	const bitten = new Set<number>();
	for (let made = 0, tries = 0; made < bays && tries < PLACING_TRIES; tries++) {
		const index = Math.floor(random.next() * necks.length);
		const neck = necks[index];
		if (!neck || bitten.has(index)) continue;
		bitten.add(index);
		const brush = drawn(rules.bays.brushOfSide);
		const [a, b] = neck.line as [Point, Point];
		const at = random.between(HALF * HALF, 1 - HALF * HALF);
		const mid: Point = [a[0] + (b[0] - a[0]) * at, a[1] + (b[1] - a[1]) * at];
		const out = turned(across(lakeSide), random.between(-SWAY_RAD, SWAY_RAD));
		const shore = neck.brush * HALF;
		const line: Point[] = [
			[mid[0] + out[0] * (shore + brush), mid[1] + out[1] * (shore + brush)],
			[
				mid[0] + out[0] * shore * rules.bays.reachOfNeck,
				mid[1] + out[1] * shore * rules.bays.reachOfNeck,
			],
		];
		water(line, brush);
		made += 1;
	}

	// Lakes: the first in the broadest lobe, each other in a lobe of its own, broadest first,
	// wholly inside the land and clear of the water painted before it.
	const byBreadth = lobes
		.map((lobe, index) => ({ lobe, index }))
		.sort((a, b) => b.lobe.radius - a.lobe.radius || a.index - b.index);
	const lakes = counted(rules.lakes.count);
	let lake: Point | undefined;
	let lakesMade = 0;
	for (const { lobe } of byBreadth) {
		const out = turned(across(lakeSide), random.between(-SWAY_RAD, SWAY_RAD));
		const outBy = lobe.radius * random.between(HALF * HALF, HALF);
		const from: Point = [lobe.x + out[0] * outBy, lobe.y + out[1] * outBy];
		const line = wandering(from, anyWay(), drawn(rules.lakes.lengthOfSide));
		const brush = drawn(rules.lakes.brushOfSide);
		const first = lake === undefined;
		const inside = line.every(
			(point) => depth(point) >= brush + of(rules.lakes.shoreOfSide) && offWater(point, brush),
		);
		if (!first && !inside) continue;
		water(line, brush);
		lake ??= line.at(-1);
		lakesMade += 1;
		if (lakesMade >= lakes) break;
	}

	// Islands, each off the mainland's coast by the gap its rules ask.
	const islandsOff = (line: readonly Point[], brush: number, gapShare: number) =>
		line.every((point) => depth(point) <= -(of(gapShare) + brush * HALF)) && inWorld(line, brush);
	const islands = counted(rules.islands.count);
	for (let made = 0, tries = 0; made < islands && tries < PLACING_TRIES; tries++) {
		const anchor = mainland[Math.floor(random.next() * mainland.length)];
		if (!anchor) break;
		const brush = drawn(rules.islands.brushOfSide);
		const out = anyWay();
		const outBy = anchor.radius + drawn(rules.islands.offshoreOfSide) + brush * HALF;
		const from: Point = [anchor.x + out[0] * outBy, anchor.y + out[1] * outBy];
		const line = wandering(from, anyWay(), drawn(rules.islands.lengthOfSide));
		if (!islandsOff(line, brush, rules.islands.offshoreOfSide.least)) continue;
		surface(line, brush, 'land', swelling);
		made += 1;
	}

	// Groups of islands: small ones strung out along a line offshore, as a chain or a cluster.
	const groups = counted(rules.islandGroups.count);
	for (let made = 0, tries = 0; made < groups && tries < PLACING_TRIES; tries++) {
		const anchor = mainland[Math.floor(random.next() * mainland.length)];
		if (!anchor) break;
		const out = anyWay();
		const outBy = anchor.radius + drawn(rules.islandGroups.offshoreOfSide);
		const start: Point = [anchor.x + out[0] * outBy, anchor.y + out[1] * outBy];
		const chain = densified(
			wandering(
				start,
				turned(out, QUARTER_TURN * eitherSide()),
				drawn(rules.islandGroups.lengthOfSide),
			),
		);
		const members = counted(rules.islandGroups.islands);
		const placed: { line: Point[]; brush: number }[] = [];
		for (let k = 0; k < members; k++) {
			const at = chain[Math.round((k / Math.max(1, members - 1)) * (chain.length - 1))] as Point;
			const brush = drawn(rules.islandGroups.brushOfSide);
			const line = wandering(at, anyWay(), drawn(rules.islandGroups.islandLengthOfSide));
			if (islandsOff(line, brush, rules.islands.offshoreOfSide.least)) placed.push({ line, brush });
		}
		if (placed.length < rules.islandGroups.leastKept) continue;
		for (const { line, brush } of placed) surface(line, brush, 'land', swelling);
		made += 1;
	}

	// Relief: a range along the spine, a spur off it, hills past its ends and a broader stretch
	// of them elsewhere. Each keeps inside the coast and off the water.
	const inset = of(rules.reliefInsetOfSide);
	/** Paints relief along a line wherever it has room, and gives back the stretches painted. */
	const relief = (line: readonly Point[], brush: number, value: ClassId, pressure: Pressure) => {
		const runs = runsOf(
			densified(line),
			(point) => depth(point) >= brush * HALF + inset && offWater(point, brush * HALF),
		);
		for (const run of runs) layers.relief.push({ ...stroke(run, brush, pressure), value });
		return runs;
	};
	/**
	 * How broad a range's brush may be at a point and keep inside the coast and off the water. A
	 * range may come down to the coast, as ranges do; other relief keeps `inset` inside it.
	 */
	const roomAt = (point: Point) => {
		let room = 2 * depth(point);
		for (const disc of waters) {
			room = Math.min(room, 2 * (distance(disc.x - point[0], disc.y - point[1]) - disc.radius));
		}
		return room;
	};
	/**
	 * Paints a range along a line as one chain: in short strokes, each as broad as the brush or
	 * as the land there allows, so it narrows where the land does and breaks only where even
	 * the narrowest brush has no room. Gives back the stretches painted.
	 */
	const rangeAlong = (line: readonly Point[], brush: number, least: number, value: ClassId) => {
		const runs = runsOf(densified(line), (point) => roomAt(point) >= least);
		for (const run of runs) {
			for (let from = 0; from + 1 < run.length; from += STEPS_PER_SEGMENT) {
				const piece = run.slice(from, from + STEPS_PER_SEGMENT + 1);
				const fits = Math.min(brush, ...piece.map(roomAt));
				layers.relief.push({ ...stroke(thinned(piece), fits, even), value });
			}
		}
		return runs;
	};
	const rangeBrush = drawn(rules.range.brushOfSide);
	const share = random.between(rules.range.alongSpine.least, rules.range.alongSpine.most);
	const begins = random.next() * (1 - share);
	const setOff = across(rangeSide);
	const setOffBy = drawn(rules.range.offsetOfSide);
	const lobeLine = densified(lobes.map((lobe): Point => [lobe.x, lobe.y]));
	const ranges = rangeAlong(
		lobeLine
			.slice(Math.floor(begins * lobeLine.length), Math.ceil((begins + share) * lobeLine.length))
			.map(([x, y]): Point => [x + setOff[0] * setOffBy, y + setOff[1] * setOffBy]),
		rangeBrush,
		of(rules.range.leastBrushOfSide),
		classes.range,
	);
	const high = ranges.flatMap((range) => densified(range));

	const spurLobe = anyLobe();
	const spurRoot =
		spurLobe && (nearestOf(high, [spurLobe.x, spurLobe.y]) ?? ([spurLobe.x, spurLobe.y] as Point));
	if (spurRoot) {
		const out = turned(across(rangeSide), random.between(-SWAY_RAD, SWAY_RAD));
		const spurs = relief(
			wandering(spurRoot, out, drawn(rules.spur.lengthOfSide)),
			drawn(rules.spur.brushOfSide),
			classes.range,
			tapering,
		);
		high.push(...spurs.flatMap((spur) => densified(spur)));
	}

	// Hills run on past both ends of the longest stretch of the range.
	const [range = []] = ranges;
	for (const [end, before] of [
		[range.at(-1), range.at(-2)],
		[range[0], range[1]],
	]) {
		const onward = end && before && toward(before, end);
		if (end && onward) {
			relief(
				wandering(end, onward, drawn(rules.hills.lengthOfSide)),
				drawn(rules.hills.brushOfSide),
				classes.hills,
				tapering,
			);
		}
	}
	// A stretch of hills on its own, away from the range where there is room for that.
	const uplandBrush = drawn(rules.upland.brushOfSide);
	const upland = (awayFromRange: boolean, brush: number) => {
		for (let tries = 0; tries < PLACING_TRIES; tries++) {
			const lobe = anyLobe();
			if (!lobe) return false;
			const out = anyWay();
			const outBy = random.next() * lobe.radius;
			const from: Point = [lobe.x + out[0] * outBy, lobe.y + out[1] * outBy];
			const nearHigh = nearestOf(high, from);
			if (awayFromRange && nearHigh && apart(nearHigh, from) < rangeBrush + brush) continue;
			const line = wandering(from, anyWay(), drawn(rules.upland.lengthOfSide));
			if (relief(line, brush, classes.hills, swelling).length > 0) return true;
		}
		return false;
	};
	// Where the land has no room for an upland that broad, a narrower one, as narrow as hills go.
	if (!upland(true, uplandBrush) && !upland(false, uplandBrush))
		upland(false, of(rules.hills.brushOfSide.least));
	if (lake && classes.basin) {
		const out = across(lakeSide);
		const reach = of(rules.basin.lengthOfSide);
		const brush = of(rules.basin.brushOfSide);
		const [low] = runsOf(
			densified([lake, [lake[0] + out[0] * reach, lake[1] + out[1] * reach]]),
			(point) => depth(point) >= brush * HALF,
		);
		if (low) layers.relief.push({ ...stroke(low, brush, tapering), value: classes.basin });
	}

	// Cover: forest on the side of the high ground the wind reaches first, lighter cover in its
	// lee. A bearing runs clockwise from north, and north is up the page.
	const [windCos, windSin] = cosSin(
		(watercourseGenerator.windFromDeg / DEGREES_PER_TURN) * FULL_TURN,
	);
	const upwind: Heading = [windSin, -windCos];
	const coverInset = of(rules.coverInsetOfSide);
	const grown: Disc[] = [];
	/** Paints up to a group's count of a cover, to the windward of the high ground or in its lee, or on either side; says how many. */
	const cover = (
		value: ClassId,
		group: StarterGenerator['forests'],
		windward?: boolean,
	): number => {
		const wanted = counted(group.count);
		let made = 0;
		for (let tries = 0; made < wanted && tries < PLACING_TRIES; tries++) {
			const lobe = anyLobe();
			if (!lobe) break;
			const brush = drawn(group.brushOfSide);
			const radius = brush * HALF;
			const out = anyWay();
			const outBy = random.next() * lobe.radius;
			const at: Point = [lobe.x + out[0] * outBy, lobe.y + out[1] * outBy];
			const nearHigh = nearestOf(high, at);
			if (windward !== undefined && nearHigh) {
				const toWindward =
					(at[0] - nearHigh[0]) * upwind[0] + (at[1] - nearHigh[1]) * upwind[1] > 0;
				if (toWindward !== windward) continue;
			}
			if (nearHigh && apart(nearHigh, at) < rangeBrush * HALF + radius * HALF) continue;
			if (depth(at) < radius * HALF + coverInset || !offWater(at, radius * HALF)) continue;
			if (grown.some((other) => distance(other.x - at[0], other.y - at[1]) < other.radius + radius))
				continue;
			const way = turned(along, random.between(-QUARTER_TURN, QUARTER_TURN));
			const length = drawn(group.lengthOfSide);
			const from: Point = [at[0] - way[0] * length * HALF, at[1] - way[1] * length * HALF];
			const [kept] = runsOf(
				densified(wandering(from, way, length)),
				(point) => depth(point) >= coverInset && offWater(point, 0),
			);
			if (!kept) continue;
			layers.cover.push({ ...stroke(kept, brush, swelling), value });
			grown.push({ x: at[0], y: at[1], radius: radius + length * HALF });
			made += 1;
		}
		return made;
	};
	// Where the windward side has no room for a forest, the continent has one all the same.
	if (cover(classes.forest, rules.forests, true) === 0) cover(classes.forest, rules.forests);
	if (classes.grove) cover(classes.grove, rules.groves, false);

	return layers;
}
