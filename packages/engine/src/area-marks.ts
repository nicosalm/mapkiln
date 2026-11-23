// Marks that fill painted cover: tree crowns, reeds. Each class's treatment comes from the
// style; sites come from the hierarchical scatter, and every glyph is sized to fit the painted
// width where it stands. Glyphs then stand on the terrain: lifted with the ground in the tilted
// view, and left out where nearer terrain hides the spot they stand on.
//
// All marks share one back-to-front order by where they stand, so whatever is lower on the map
// overlaps what is behind it. Work is split into world-anchored tiles aligned to each class's
// scatter cells, fingerprinted by everything they read, so an edit recomputes only the tiles
// around it. Output is one item per horizontal strip, drawn top to bottom, so the depth order
// holds across tile seams.
import type { AreaTreatment, ClassId } from '@map/packs';
import type { Bounds, Mark, MarkStyle, MarksItem, Ring } from '@map/scene';
import { Fingerprint, hashString } from '@map/shared';
import { getBoundsPaths, type Paths64, rectClip } from 'clipper2-ts';
import { pathsToRings, type WorldFrame } from './geometry';
import { gridCovering, rasterize, sampleGrid, signedDistance } from './grid';
import { cellSize, finestLevel, scatter } from './scatter';
import { type Glyph, legibleMark, type MarksRenderer, rendererFor } from './treatments';

/**
 * Tiles are about this size on paper, rounded to a power-of-two number of scatter cells so
 * they align with the scatter's levels. Output strips are the same height.
 */
const TILE_MM = 16;
/** The inside-distance field resolves this many samples per finest scatter cell... */
const FIELD_CELLS_PER_SCATTER_CELL = 4;
/** ...but never finer or coarser than these on paper. */
const FIELD_CELL_MIN_MM = 0.08;
const FIELD_CELL_MAX_MM = 0.4;
const FIELD_PAD_CELLS = 2;
/**
 * Glyphs are centered on their site and shrink until they reach no farther from it than this
 * many times the site's distance inside the edge: they fit the stroke they were painted with,
 * overhanging its edge by at most a quarter.
 */
const FIT_REACH_OF_INSIDE = 1.25;
/** Lifts enter strip keys rounded to this, in meters: finer changes don't move a glyph visibly. */
const LIFT_KEY_M = 1;

/** One painted class to fill with marks. */
export interface AreaClassMarks {
	classId: ClassId;
	/** The class's natural outline on land, in world units. */
	outline: Paths64;
	treatment: AreaTreatment;
	provenance: string[];
}

/** Where glyphs stand: how far the ground lifts a point up the page, and whether it shows. */
export interface Ground {
	place(x: number, y: number): { liftM: number; visible: boolean };
}

/** Flat, open ground: nothing lifted, nothing hidden. */
export const FLAT_GROUND: Ground = { place: () => ({ liftM: 0, visible: true }) };

export interface MarksOptions {
	frame: WorldFrame;
	metersPerMm: number;
	ground: Ground;
}

interface PlacedMark {
	x: number;
	/** The glyph's base: depth order sorts on it. */
	y: number;
	id: string;
	glyph: Glyph;
	/** The glyph as last lifted onto the terrain, kept while the ground under it is unchanged. */
	lifted?: { liftM: number; glyph: Glyph };
}

interface TileEntry {
	fingerprint: string;
	marks: PlacedMark[];
}

/** Tile results from previous runs, reused when a tile's fingerprint matches. */
export class MarksCache {
	tiles = new Map<string, TileEntry>();
	/** Strip items as last built, reused when a strip's key matches. */
	strips = new Map<string, MarksItem>();
	computed = 0;
	reused = 0;
}

function tileCells(scatterCellM: number, metersPerMm: number): number {
	let cells = 1;
	while (cells * 2 * scatterCellM <= TILE_MM * metersPerMm) cells *= 2;
	return cells;
}

function fingerprintPaths(fingerprint: Fingerprint, paths: Paths64): Fingerprint {
	for (const path of paths) {
		fingerprint.add(path.length);
		for (const point of path) fingerprint.add(point.x).add(point.y);
	}
	return fingerprint;
}

/** Everything about a class that holds for all its tiles. */
interface ClassPlan extends AreaClassMarks {
	renderer: MarksRenderer<AreaTreatment>;
	finestSpacingM: number;
	tileM: number;
	fieldCellM: number;
	padM: number;
	key: string;
	style: MarkStyle;
}

function planClass(input: AreaClassMarks, options: MarksOptions): ClassPlan {
	const { metersPerMm, frame } = options;
	const { treatment } = input;
	const renderer = rendererFor(treatment);
	const finestSpacingM = renderer.finestSpacingMm(treatment) * metersPerMm;
	const scatterCellM = cellSize(finestLevel(finestSpacingM));
	const fieldCellM = Math.min(
		FIELD_CELL_MAX_MM * metersPerMm,
		Math.max(FIELD_CELL_MIN_MM * metersPerMm, scatterCellM / FIELD_CELLS_PER_SCATTER_CELL),
	);
	return {
		...input,
		renderer,
		finestSpacingM,
		tileM: scatterCellM * tileCells(scatterCellM, metersPerMm),
		fieldCellM,
		padM: renderer.reachMm(treatment) * metersPerMm + fieldCellM * FIELD_PAD_CELLS,
		key: JSON.stringify({ classId: input.classId, treatment, metersPerMm, frame }),
		style: {
			fill: 'paper',
			shadeFill: 'shade',
			stroke: { color: 'ink', widthMm: renderer.lineWidthMm(treatment) },
		},
	};
}

function computeTile(
	tile: Bounds,
	window: Paths64,
	plan: ClassPlan,
	options: MarksOptions,
): PlacedMark[] {
	const { renderer, treatment, classId } = plan;
	const { metersPerMm, frame } = options;
	const grid = gridCovering(tile, plan.fieldCellM, plan.padM);
	const inside = signedDistance(grid, rasterize(grid, pathsToRings(window, frame.quantumM)));
	const seed = hashString(`cover/${classId}/marks`, frame.seed);
	const footprint = renderer.footprintMm(treatment);
	const reachMm = Math.max(footprint.halfWidth, footprint.height / 2);
	const insideAt = (x: number, y: number) => sampleGrid(grid, inside, x, y);
	/** Full size, shrunk to fit the painted width here, never below the minimum. */
	const scaleAt = (insideMm: number) =>
		Math.max(renderer.minScale, Math.min((FIT_REACH_OF_INSIDE * insideMm) / reachMm, 1));
	/** Glyphs are drawn up from their base; the base sits half a glyph below the site. */
	const baseOf = (y: number, scale: number) => y + (footprint.height * scale * metersPerMm) / 2;
	const sites = scatter(tile, {
		finestSpacingM: plan.finestSpacingM,
		seed,
		spacingAt: (x, y) => {
			const insideMm = insideAt(x, y) / metersPerMm;
			if (insideMm < treatment.edgeMarginMm) return Number.POSITIVE_INFINITY;
			const scale = scaleAt(insideMm);
			return (
				renderer.spacingMm(treatment, { x, y, insideMm, scale, metersPerMm, seed }) * metersPerMm
			);
		},
	});
	return sites.map(({ x, y, id, hash }) => {
		const scale = scaleAt(insideAt(x, y) / metersPerMm);
		const base = baseOf(y, scale);
		const site = { x, y: base, id, hash, scale };
		return { x, y: base, id, glyph: legibleMark(renderer, treatment, site, metersPerMm) };
	});
}

interface StripMark {
	x: number;
	y: number;
	id: string;
	style: number;
	source: string;
	liftM: number;
	glyph: Glyph;
}

function compareText(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

/** Back to front: marks lower on the map stand in front of those above them. */
function drawOrder(a: StripMark, b: StripMark): number {
	return a.y - b.y || a.x - b.x || compareText(a.id, b.id) || a.style - b.style;
}

function lifted(ring: Ring, liftM: number): Ring {
	if (liftM === 0) return ring;
	const out = Float64Array.from(ring);
	for (let i = 1; i < out.length; i += 2) out[i] = (out[i] ?? 0) - liftM;
	return out;
}

/** The glyph as it stands on the tilted ground, reusing the last lift when it is unchanged. */
function standing(mark: PlacedMark, liftM: number): Glyph {
	if (mark.lifted?.liftM === liftM) return mark.lifted.glyph;
	const { glyph } = mark;
	const raised: Glyph = {
		...(glyph.body ? { body: lifted(glyph.body, liftM) } : {}),
		...(glyph.shade ? { shade: glyph.shade.map((ring) => lifted(ring, liftM)) } : {}),
		lines: glyph.lines.map((ring) => lifted(ring, liftM)),
	};
	mark.lifted = { liftM, glyph: raised };
	return raised;
}

/** Scene items for the marks of every painted cover class, in one shared depth order. */
export function areaMarks(
	classes: readonly AreaClassMarks[],
	options: MarksOptions,
	cache: MarksCache,
): MarksItem[] {
	const { frame, metersPerMm, ground } = options;
	const plans = [...classes]
		.sort((a, b) => compareText(a.classId, b.classId))
		.map((input) => planClass(input, options));
	const placed: StripMark[] = [];
	const live = new Set<string>();
	plans.forEach((plan, style) => {
		const padUnits = Math.ceil(plan.padM / frame.quantumM);
		const bounds = getBoundsPaths(plan.outline);
		const toTile = (units: number) => Math.floor((units * frame.quantumM) / plan.tileM);
		for (let ty = toTile(bounds.top); ty <= toTile(bounds.bottom); ty++) {
			for (let tx = toTile(bounds.left); tx <= toTile(bounds.right); tx++) {
				const tile = {
					minX: tx * plan.tileM,
					minY: ty * plan.tileM,
					maxX: (tx + 1) * plan.tileM,
					maxY: (ty + 1) * plan.tileM,
				};
				const window = rectClip(
					{
						left: Math.floor(tile.minX / frame.quantumM) - padUnits,
						top: Math.floor(tile.minY / frame.quantumM) - padUnits,
						right: Math.ceil(tile.maxX / frame.quantumM) + padUnits,
						bottom: Math.ceil(tile.maxY / frame.quantumM) + padUnits,
					},
					plan.outline,
				);
				if (window.length === 0) continue;
				const key = `${plan.classId}/${tx},${ty}`;
				live.add(key);
				const fingerprint = fingerprintPaths(
					new Fingerprint().addString(plan.key).add(tx).add(ty),
					window,
				).digest();
				let entry = cache.tiles.get(key);
				if (entry && entry.fingerprint === fingerprint) {
					cache.reused += 1;
				} else {
					entry = { fingerprint, marks: computeTile(tile, window, plan, options) };
					cache.tiles.set(key, entry);
					cache.computed += 1;
				}
				for (const mark of entry.marks) {
					const { liftM, visible } = ground.place(mark.x, mark.y);
					if (!visible) continue;
					const { x, y, id } = mark;
					placed.push({
						x,
						y,
						id,
						style,
						source: fingerprint,
						liftM,
						glyph: standing(mark, liftM),
					});
				}
			}
		}
	});
	for (const key of cache.tiles.keys()) if (!live.has(key)) cache.tiles.delete(key);
	return depthStrips(placed, plans, TILE_MM * metersPerMm, cache);
}

/** One marks item per horizontal strip, top to bottom, each sorted back to front. */
function depthStrips(
	placed: StripMark[],
	plans: readonly ClassPlan[],
	stripM: number,
	cache: MarksCache,
): MarksItem[] {
	const strips = new Map<number, StripMark[]>();
	for (const mark of placed) {
		const strip = Math.floor(mark.y / stripM);
		const list = strips.get(strip);
		if (list) list.push(mark);
		else strips.set(strip, [mark]);
	}
	const styles = plans.map((plan) => plan.style);
	const items = [...strips.entries()]
		.sort(([a], [b]) => a - b)
		.map(([strip, marks]): MarksItem => {
			const used = [...new Set(marks.map((mark) => mark.style))].sort((a, b) => a - b);
			const fingerprint = new Fingerprint().add(strip);
			for (const source of [...new Set(marks.map((mark) => mark.source))].sort()) {
				fingerprint.addString(source);
			}
			for (const style of used) {
				const plan = plans[style];
				fingerprint
					.add(style)
					.addString(plan?.key ?? '')
					.addString(plan?.provenance.join() ?? '');
			}
			for (const mark of marks) {
				fingerprint.addString(mark.id).add(Math.round(mark.liftM / LIFT_KEY_M));
			}
			const key = fingerprint.digest();
			const id = `marks/${strip}`;
			const previous = cache.strips.get(id);
			if (previous?.key === key) return previous;
			marks.sort(drawOrder);
			return {
				kind: 'marks',
				id,
				layer: 'marks',
				styles,
				marks: marks.map((mark): Mark => ({ ...mark.glyph, style: mark.style })),
				provenance: [...new Set(used.flatMap((style) => plans[style]?.provenance ?? []))],
				key,
			};
		});
	cache.strips = new Map(items.map((item) => [item.id, item]));
	return items;
}
