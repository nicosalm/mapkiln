import { type InkStyle, type SurfaceGenerator, surfaceGenerator } from '@map/packs';
import type { Bounds, Scene, SceneItem } from '@map/scene';
import { FillRule, intersect } from 'clipper2-ts';
import { coastline } from './coast';
import { echoLines } from './echo';
import { pathsToRings, ringToPath, type WorldFrame } from './geometry';
import { foldSurface, type SurfaceOp } from './surface';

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

export function deriveInkMap({
	ops,
	frame,
	view,
	style,
	generator = surfaceGenerator,
}: DeriveInput): Derived {
	const land = intersect(
		foldSurface(ops, frame),
		[ringToPath(boundsRing(view.extent), frame.quantumM, 0)],
		FillRule.NonZero,
	);
	const coastPaths = coastline(land, ops, {
		frame,
		metersPerMm: view.metersPerMm,
		generator,
		extent: view.extent,
	});
	const coast = pathsToRings(coastPaths, frame.quantumM);
	const echoes = echoLines(coastPaths, style.echoLines, {
		frame,
		metersPerMm: view.metersPerMm,
		wobbleMm: style.echoWobbleMm,
		wobbleWavelengthMm: style.echoWobbleWavelengthMm,
		simplifyMm: style.echoSimplifyMm,
	});
	const provenance = ops.map((op) => op.id);

	const items: SceneItem[] = [
		...echoes.map(
			(rings, index): SceneItem => ({
				kind: 'path',
				id: `echo-${index}`,
				layer: 'water',
				rings,
				closed: true,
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
		},
	};
}
