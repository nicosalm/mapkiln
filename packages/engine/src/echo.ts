// Echo lines: water-side offsets of the coastline that merge between nearby islands,
// like the concentric lines of a hand-drawn ink map. Spacing is in paper millimeters.
import type { EchoLine } from '@map/packs';
import type { Ring } from '@map/scene';
import { noise3 } from '@map/shared';
import { EndType, inflatePaths, JoinType, type Paths64, simplifyPaths } from 'clipper2-ts';
import type { WorldFrame } from './geometry';

const MITER_LIMIT = 2;
const ARC_TOLERANCE_OF_WIDTH = 0.25;
const WOBBLE_SAMPLES_PER_WAVELENGTH = 8;
const WOBBLE_Z = 303.9;

export interface EchoOptions {
	frame: WorldFrame;
	metersPerMm: number;
	wobbleMm: number;
	wobbleWavelengthMm: number;
	/** Coast detail finer than this is dropped before offsetting; echo lines are smoother than the coast. */
	simplifyMm: number;
}

function wobble(
	path: Paths64[number],
	amplitudeM: number,
	wavelengthM: number,
	frame: WorldFrame,
	seed: number,
): Ring {
	const spacing = wavelengthM / WOBBLE_SAMPLES_PER_WAVELENGTH;
	const out: number[] = [];
	for (let i = 0; i < path.length; i++) {
		const a = path[i];
		const b = path[(i + 1) % path.length];
		if (!a || !b) continue;
		const ax = a.x * frame.quantumM;
		const ay = a.y * frame.quantumM;
		const dx = b.x * frame.quantumM - ax;
		const dy = b.y * frame.quantumM - ay;
		const length = Math.hypot(dx, dy);
		if (length === 0) continue;
		const steps = Math.max(1, Math.ceil(length / spacing));
		for (let s = 0; s < steps; s++) {
			const t = s / steps;
			const x = ax + dx * t;
			const y = ay + dy * t;
			const d = amplitudeM * noise3(x / wavelengthM, y / wavelengthM, WOBBLE_Z, seed);
			out.push(x + (dy / length) * d, y + (-dx / length) * d);
		}
	}
	return Float64Array.from(out);
}

export function echoLines(
	land: Paths64,
	lines: readonly EchoLine[],
	options: EchoOptions,
): Ring[][] {
	const { frame, metersPerMm } = options;
	const units = (mm: number) => (mm * metersPerMm) / frame.quantumM;
	const simplified = simplifyPaths(land, units(options.simplifyMm), true);
	return lines.map((line, index) => {
		const offset = units(line.offsetMm);
		const closing = units(line.smoothingMm);
		const arcTolerance = units(line.widthMm) * ARC_TOLERANCE_OF_WIDTH;
		const grown = inflatePaths(
			simplified,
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
		return closed.map((path) =>
			wobble(
				path,
				options.wobbleMm * metersPerMm,
				options.wobbleWavelengthMm * metersPerMm,
				frame,
				frame.seed + index,
			),
		);
	});
}
