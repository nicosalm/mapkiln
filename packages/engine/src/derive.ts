import { type InkStyle, type SurfaceGenerator, surfaceGenerator } from '@map/packs';
import type { Bounds, Ring, Scene, SceneItem } from '@map/scene';
import { difference, FillRule, intersect, type Paths64 } from 'clipper2-ts';
import { CoastCache, coastline } from './coast';
import { EchoCache, echoLines } from './echo';
import { pathsToRings, ringToPath, type WorldFrame } from './geometry';
import { FoldCache, type SurfaceOp } from './surface';

export interface ViewSpec {
	/** The world's bounds: land is clipped to it. The canvas itself shows no border. */
	extent: Bounds;
	metersPerMm: number;
}

export interface DeriveInput {
	ops: readonly SurfaceOp[];
	frame: WorldFrame;
	view: ViewSpec;
	style: InkStyle;
	generator?: SurfaceGenerator;
}

export interface DeriveStats {
	coastVertices: number;
	echoVertices: number;
	tilesComputed: number;
	tilesReused: number;
	opsReplayed: number;
}

/** Results reused between derives. Keep one per world; the engine worker holds it. */
export interface EngineCaches {
	fold: FoldCache;
	coast: CoastCache;
	echo: EchoCache;
}

export function createCaches(): EngineCaches {
	return { fold: new FoldCache(), coast: new CoastCache(), echo: new EchoCache() };
}

export interface Derived {
	scene: Scene;
	stats: DeriveStats;
}

function boundsRing({ minX, minY, maxX, maxY }: Bounds): Float64Array {
	return Float64Array.from([minX, minY, maxX, minY, maxX, maxY, minX, maxY]);
}

function vertexCount(rings: readonly Float64Array[]): number {
	return rings.reduce((sum, ring) => sum + ring.length / 2, 0);
}

function clippedLand(
	ops: readonly SurfaceOp[],
	frame: WorldFrame,
	extent: Bounds,
	fold: FoldCache,
): Paths64 {
	return intersect(
		fold.fold(ops, frame).land,
		[ringToPath(boundsRing(extent), frame.quantumM, 0)],
		FillRule.NonZero,
	);
}

/**
 * Exactly the land a candidate stroke would add or remove once committed: the coastline is
 * recomputed with the stroke (only the tiles it touches), then compared with the coast as
 * currently drawn. The engine is deterministic, so this matches the committed result.
 */
export function previewStroke(
	{ ops, frame, view, generator = surfaceGenerator }: Omit<DeriveInput, 'style'>,
	candidate: SurfaceOp,
	drawnCoast: readonly Ring[],
	caches: EngineCaches,
): Ring[] {
	const withStroke = [...ops, candidate];
	const next = coastline(
		clippedLand(withStroke, frame, view.extent, caches.fold),
		withStroke,
		{ frame, metersPerMm: view.metersPerMm, generator, extent: view.extent },
		caches.coast,
	);
	const current = drawnCoast.map((ring) => ringToPath(ring, frame.quantumM, 0));
	const changed =
		candidate.value === 'land'
			? difference(next, current, FillRule.NonZero)
			: difference(current, next, FillRule.NonZero);
	return pathsToRings(changed, frame.quantumM);
}

export function deriveInkMap(
	{ ops, frame, view, style, generator = surfaceGenerator }: DeriveInput,
	caches: EngineCaches = createCaches(),
): Derived {
	const tilesComputedBefore = caches.coast.computed + caches.echo.computed;
	const tilesReusedBefore = caches.coast.reused + caches.echo.reused;
	const replayedBefore = caches.fold.replayed;
	const land = clippedLand(ops, frame, view.extent, caches.fold);
	const coastPaths = coastline(
		land,
		ops,
		{
			frame,
			metersPerMm: view.metersPerMm,
			generator,
			extent: view.extent,
		},
		caches.coast,
	);
	const coast = pathsToRings(coastPaths, frame.quantumM);
	const echoes = echoLines(
		coastPaths,
		style.echoLines,
		{
			frame,
			metersPerMm: view.metersPerMm,
			wobbleMm: style.echoWobbleMm,
			wobbleWavelengthMm: style.echoWobbleWavelengthMm,
			simplifyMm: style.echoSimplifyMm,
		},
		caches.echo,
	);
	const provenance = ops.map((op) => op.id);

	const items: SceneItem[] = [
		...echoes.map(
			(rings, index): SceneItem => ({
				kind: 'path',
				id: `echo-${index}`,
				layer: 'water',
				rings,
				closed: false,
				stroke: { color: 'ink-soft', widthMm: style.echoLines[index]?.widthMm ?? 0 },
				provenance,
			}),
		),
		{
			kind: 'path',
			id: 'land',
			layer: 'land',
			rings: coast,
			closed: true,
			fill: 'paper',
			provenance,
		},
		{
			kind: 'path',
			id: 'coast',
			layer: 'coast',
			rings: coast,
			closed: true,
			stroke: { color: 'ink', widthMm: style.coastWidthMm },
			provenance,
		},
	];

	return {
		scene: { metersPerMm: view.metersPerMm, extent: view.extent, items },
		stats: {
			coastVertices: vertexCount(coast),
			echoVertices: echoes.reduce((sum, rings) => sum + vertexCount(rings), 0),
			tilesComputed: caches.coast.computed + caches.echo.computed - tilesComputedBefore,
			tilesReused: caches.coast.reused + caches.echo.reused - tilesReusedBefore,
			opsReplayed: caches.fold.replayed - replayedBefore,
		},
	};
}
