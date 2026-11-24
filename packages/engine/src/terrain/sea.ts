// The sea floor: how deep the water is everywhere, on a coarse world-anchored grid. Depth
// grows with the distance from land and varies on the way out, so shelves, shallows and deep
// basins form on their own. It is smooth, so it is kept far coarser than the land, and
// recomputed whole when the coastline changes.
import type { TerrainGenerator } from '@map/packs';
import type { SeaField } from '@map/scene';
import { Fingerprint, hashString, noise3 } from '@map/shared';
import { getBoundsPaths, type Paths64 } from 'clipper2-ts';
import { addPaths, type WorldFrame } from '../geometry';
import { depthInside, type Grid } from '../grid';
import { clamp01 } from '../math';

const SEA_Z = 52.4;
const HALF = 0.5;
/** The variation is strongest midway out: this scales `t * (1 - t)` to peak at one. */
const MIDWAY_PEAK = 4;

/** The sea as last built, kept while the coastline it was built from stands. */
export class SeaCache {
	last?: { inputs: string; sea: SeaField };
	/**
	 * How the depth varies at each cell of the sea's grid, where it has been asked for. It
	 * belongs to the place, not the coastline, so it outlasts every change to the land that
	 * keeps the grid where it is.
	 */
	swell?: { of: string; at: Float64Array };
}

export interface SeaInput {
	/** The natural coastline, in world units. */
	land: Paths64;
	/**
	 * The land as a mask on the sea's own coarse cells: a cell is land if any of the
	 * heightfield's cells in it is, so no islet is lost.
	 */
	shores: { grid: Grid; mask: Uint8Array };
	generator: TerrainGenerator;
	frame: WorldFrame;
	metersPerMm: number;
}

export function seaField(input: SeaInput, cache: SeaCache): SeaField {
	const { land, shores, generator, frame, metersPerMm } = input;
	const settings = JSON.stringify({ generator, frame, metersPerMm });
	const key = new Fingerprint().addString(settings);
	addPaths(key, land);
	const inputs = key.digest();
	if (cache.last?.inputs === inputs) return cache.last.sea;
	const cellM = shores.grid.cell;
	const reachM = generator.seaReachMm * metersPerMm;
	const bounds = getBoundsPaths(land);
	const reachCells = Math.ceil(reachM / cellM) + 1;
	const originI = Math.floor((bounds.left * frame.quantumM) / cellM) - reachCells;
	const originJ = Math.floor((bounds.top * frame.quantumM) / cellM) - reachCells;
	const width = Math.floor((bounds.right * frame.quantumM) / cellM) - originI + 1 + reachCells;
	const height = Math.floor((bounds.bottom * frame.quantumM) / cellM) - originJ + 1 + reachCells;
	const grid: Grid = { cell: cellM, originI, originJ, width, height };

	// The sea reaches beyond the heightfield's grid: out there it is all water.
	const water = new Uint8Array(width * height).fill(1);
	for (let j = 0; j < shores.grid.height; j++) {
		const row = (shores.grid.originJ + j - originJ) * width + shores.grid.originI - originI;
		for (let i = 0; i < shores.grid.width; i++) {
			const at = row + i;
			if (shores.mask[j * shores.grid.width + i] === 1 && at >= 0 && at < water.length) {
				water[at] = 0;
			}
		}
	}

	const offshore = depthInside(grid, water);
	const place = `${settings}:${originI},${originJ},${width},${height}`;
	if (cache.swell?.of !== place) {
		cache.swell = { of: place, at: new Float64Array(width * height).fill(Number.NaN) };
	}
	const swells = cache.swell.at;
	const depths = new Float32Array(width * height);
	const wavelengthM = generator.seaWavelengthMm * metersPerMm;
	const seed = hashString('terrain/sea', frame.seed);
	for (let j = 0; j < height; j++) {
		const y = (originJ + j + HALF) * cellM;
		for (let i = 0; i < width; i++) {
			const k = j * width + i;
			const out = clamp01((offshore[k] ?? 0) / reachM);
			if (out <= 0) continue;
			if (out >= 1) {
				depths[k] = generator.seaDepthM;
				continue;
			}
			const x = (originI + i + HALF) * cellM;
			let swell = swells[k] ?? Number.NaN;
			if (Number.isNaN(swell)) {
				swell = noise3(x / wavelengthM, y / wavelengthM, SEA_Z, seed);
				swells[k] = swell;
			}
			depths[k] =
				generator.seaDepthM *
				clamp01(out + generator.seaVariation * swell * MIDWAY_PEAK * out * (1 - out));
		}
	}
	const sea: SeaField = { cellM, originI, originJ, width, height, depths, key: inputs };
	cache.last = { inputs, sea };
	return sea;
}
