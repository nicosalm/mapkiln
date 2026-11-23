// Tolerant reads: each record is validated on its own. A bad record (from a buggy or
// malicious client) is quarantined and reported, never allowed to break the editor.
import type { SurfaceOp } from '@map/engine';
import type * as Y from 'yjs';
import { decodeRings } from './geometry';
import { PaintOpSchema } from './schema';
import { readMeta, surfaceOps } from './world';

export interface Quarantined {
	where: string;
	reason: string;
}

export interface SurfaceRead {
	ops: SurfaceOp[];
	quarantined: Quarantined[];
}

export function readSurface(doc: Y.Doc): SurfaceRead {
	const { quantum } = readMeta(doc).surface;
	const ops: SurfaceOp[] = [];
	const quarantined: Quarantined[] = [];
	surfaceOps(doc).forEach((raw, index) => {
		const where = `paint/surface/ops/${index}`;
		const parsed = PaintOpSchema.safeParse(raw);
		if (!parsed.success) {
			quarantined.push({
				where,
				reason: parsed.error.issues.map((issue) => issue.message).join('; '),
			});
			return;
		}
		try {
			const { rings } = decodeRings(parsed.data.geom, quantum);
			ops.push({
				id: parsed.data.id,
				value: parsed.data.value.surface,
				shape: rings,
				corridorM: parsed.data.corridor * quantum,
				roughness: parsed.data.roughness,
			});
		} catch (error) {
			quarantined.push({ where, reason: error instanceof Error ? error.message : String(error) });
		}
	});
	return { ops, quarantined };
}
