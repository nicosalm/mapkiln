// Echo lines (water lining): water-side offsets of the coastline that merge between nearby
// islands. Spacing is in paper millimeters.
//
// Computed in world-anchored tiles: each tile offsets only the coast within a padded window,
// then clips its lines exactly to the tile. Lines from neighboring tiles meet end to end, and
// a tile is recomputed only when the coast in its window changes.
import type { EchoLine } from '@map/packs';
import type { Ring } from '@map/scene';
import { Fingerprint, noise3 } from '@map/shared';
import {
	EndType,
	getBoundsPaths,
	inflatePaths,
	JoinType,
	type Path64,
	type Paths64,
	type Rect64,
	rectClip,
	rectClipLines,
	simplifyPaths,
} from 'clipper2-ts';
import { distance, type WorldFrame } from './geometry';

const MITER_LIMIT = 2;
const ARC_TOLERANCE_OF_WIDTH = 0.25;
const WOBBLE_SAMPLES_PER_WAVELENGTH = 8;
const WOBBLE_Z = 303.9;
/** Tile edge on paper. Large enough that most strokes touch one or two tiles. */
const TILE_MM = 96;
/** Extra window beyond the widest line, so clipping the coast never shows inside a tile. */
const WINDOW_SLACK_MM = 1;

export interface EchoOptions {
	frame: WorldFrame;
	metersPerMm: number;
	wobbleMm: number;
	wobbleWavelengthMm: number;
	/** Coast detail finer than this is dropped before offsetting; echo lines are smoother than the coast. */
	simplifyMm: number;
}

/** Tile results from previous runs, reused when a tile's fingerprint matches. */
export class EchoCache {
	tiles = new Map<string, { fingerprint: string; lines: Ring[][] }>();
	computed = 0;
	reused = 0;
}

function wobble(
	path: Path64,
	amplitudeM: number,
	wavelengthM: number,
	frame: WorldFrame,
	seed: number,
): Path64 {
	const spacing = wavelengthM / WOBBLE_SAMPLES_PER_WAVELENGTH;
	const out: Path64 = [];
	for (let i = 0; i < path.length; i++) {
		const a = path[i];
		const b = path[(i + 1) % path.length];
		if (!a || !b) continue;
		const ax = a.x * frame.quantumM;
		const ay = a.y * frame.quantumM;
		const dx = b.x * frame.quantumM - ax;
		const dy = b.y * frame.quantumM - ay;
		const length = distance(dx, dy);
		if (length === 0) continue;
		const steps = Math.max(1, Math.ceil(length / spacing));
		for (let s = 0; s < steps; s++) {
			const t = s / steps;
			const x = ax + dx * t;
			const y = ay + dy * t;
			const d = amplitudeM * noise3(x / wavelengthM, y / wavelengthM, WOBBLE_Z, seed);
			out.push({
				x: Math.round((x + (dy / length) * d) / frame.quantumM),
				y: Math.round((y + (-dx / length) * d) / frame.quantumM),
			});
		}
	}
	const first = out[0];
	if (first) out.push({ ...first });
	return out;
}

function toRing(path: Path64, quantumM: number): Ring {
	const ring = new Float64Array(path.length * 2);
	path.forEach((point, i) => {
		ring[i * 2] = point.x * quantumM;
		ring[i * 2 + 1] = point.y * quantumM;
	});
	return ring;
}

function tileLines(
	coast: Paths64,
	tile: Rect64,
	window: Rect64,
	lines: readonly EchoLine[],
	options: EchoOptions,
): Ring[][] {
	const { frame, metersPerMm } = options;
	const units = (mm: number) => (mm * metersPerMm) / frame.quantumM;
	const local = simplifyPaths(rectClip(window, coast), units(options.simplifyMm), true);
	return lines.map((line, index) => {
		if (local.length === 0) return [];
		const offset = units(line.offsetMm);
		const closing = units(line.smoothingMm);
		const arcTolerance = units(line.widthMm) * ARC_TOLERANCE_OF_WIDTH;
		const grown = inflatePaths(
			local,
			offset + closing,
			JoinType.Round,
			EndType.Polygon,
			MITER_LIMIT,
			arcTolerance,
		);
		const closed = inflatePaths(
			grown,
			-closing,
			JoinType.Round,
			EndType.Polygon,
			MITER_LIMIT,
			arcTolerance,
		);
		const wobbled = closed.map((path) =>
			wobble(
				path,
				options.wobbleMm * metersPerMm,
				options.wobbleWavelengthMm * metersPerMm,
				frame,
				frame.seed + index,
			),
		);
		return rectClipLines(tile, wobbled).map((path) => toRing(path, frame.quantumM));
	});
}

function fingerprintWindow(coast: Paths64, window: Rect64, key: string): string {
	const fingerprint = new Fingerprint().addString(key);
	for (const path of rectClip(window, coast)) {
		fingerprint.add(path.length);
		for (const point of path) fingerprint.add(point.x).add(point.y);
	}
	return fingerprint.digest();
}

/** Echo lines as open polylines (world meters), one list per style line. */
export function echoLines(
	coast: Paths64,
	lines: readonly EchoLine[],
	options: EchoOptions,
	cache: EchoCache = new EchoCache(),
): Ring[][] {
	const result: Ring[][] = lines.map(() => []);
	if (coast.length === 0) {
		cache.tiles.clear();
		return result;
	}
	const { frame, metersPerMm } = options;
	const units = (mm: number) => Math.round((mm * metersPerMm) / frame.quantumM);
	const widest = lines.reduce((max, line) => Math.max(max, line.offsetMm + line.smoothingMm), 0);
	const reach = units(widest + options.wobbleMm);
	const pad = units(widest + options.wobbleMm + options.simplifyMm + WINDOW_SLACK_MM);
	const size = units(TILE_MM);
	const bounds = getBoundsPaths(coast);
	const key = JSON.stringify({ lines, options });
	const live = new Set<string>();

	for (
		let tx = Math.floor((bounds.left - reach) / size);
		tx <= Math.floor((bounds.right + reach) / size);
		tx++
	) {
		for (
			let ty = Math.floor((bounds.top - reach) / size);
			ty <= Math.floor((bounds.bottom + reach) / size);
			ty++
		) {
			const tile = {
				left: tx * size,
				top: ty * size,
				right: (tx + 1) * size,
				bottom: (ty + 1) * size,
			};
			const window = {
				left: tile.left - pad,
				top: tile.top - pad,
				right: tile.right + pad,
				bottom: tile.bottom + pad,
			};
			const tileKey = `${tx},${ty}`;
			live.add(tileKey);
			const fingerprint = fingerprintWindow(coast, window, key);
			let entry = cache.tiles.get(tileKey);
			if (entry && entry.fingerprint === fingerprint) {
				cache.reused += 1;
			} else {
				entry = { fingerprint, lines: tileLines(coast, tile, window, lines, options) };
				cache.tiles.set(tileKey, entry);
				cache.computed += 1;
			}
			entry.lines.forEach((rings, index) => {
				result[index]?.push(...rings);
			});
		}
	}
	for (const tileKey of cache.tiles.keys()) if (!live.has(tileKey)) cache.tiles.delete(tileKey);
	return result;
}
