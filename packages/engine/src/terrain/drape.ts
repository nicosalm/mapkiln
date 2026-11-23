// Draping: drawing something that lies on the ground (a coastline, a river, a road) into the
// tilted view. Each point is lifted with the ground, and the line is cut where nearer terrain
// hides it.
import type { Ring } from '@map/scene';
import type { TerrainView } from './view';

/**
 * Lines are checked against the terrain at least this often per view pixel, so a short
 * hidden stretch is never skipped over.
 */
const STEPS_PER_PIXEL = 1;

/** The visible parts of a line on the ground, as open polylines on the page. */
export function drape(view: TerrainView, line: Ring, closed: boolean): Ring[] {
	const step = view.pixelM / STEPS_PER_PIXEL;
	const n = line.length / 2;
	const count = closed ? n + 1 : n;
	const runs: Ring[] = [];
	let run: number[] = [];
	const flush = () => {
		if (run.length >= 4) runs.push(Float64Array.from(run));
		run = [];
	};
	const visit = (x: number, y: number) => {
		const { liftM, visible } = view.place(x, y);
		if (visible) run.push(x, y - liftM);
		else flush();
	};
	for (let v = 0; v < count; v++) {
		const x = line[(v % n) * 2] ?? 0;
		const y = line[(v % n) * 2 + 1] ?? 0;
		if (v > 0) {
			const px = line[((v - 1) % n) * 2] ?? 0;
			const py = line[((v - 1) % n) * 2 + 1] ?? 0;
			const steps = Math.ceil(Math.sqrt((x - px) ** 2 + (y - py) ** 2) / step);
			for (let s = 1; s < steps; s++)
				visit(px + ((x - px) * s) / steps, py + ((y - py) * s) / steps);
		}
		visit(x, y);
	}
	flush();
	return runs;
}

/** Shapes on the ground lifted into the tilted view, without hiding anything: for previews. */
export function lift(view: TerrainView, rings: readonly Ring[]): Ring[] {
	return rings.map((ring) => {
		const out = Float64Array.from(ring);
		for (let i = 0; i + 1 < out.length; i += 2) {
			out[i + 1] = (out[i + 1] ?? 0) - view.liftAt(out[i] ?? 0, out[i + 1] ?? 0);
		}
		return out;
	});
}
