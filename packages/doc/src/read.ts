// Tolerant reads: each record is validated on its own. A bad record (from a buggy or
// malicious client) is quarantined and reported, never allowed to break the editor.
import type { AreaOp, SurfaceOp, WorldLayers } from '@map/engine';
import type { Ring } from '@map/scene';
import type * as Y from 'yjs';
import { decodeRings } from './geometry';
import {
	type PaintLayerRole,
	PaintOpSchema,
	PaintValueSchemas,
	SettingIdSchema,
	SettingValueSchema,
} from './schema';
import { layerOps, readMeta, settingsMap } from './world';

export interface Quarantined {
	where: string;
	reason: string;
}

export interface WorldRead {
	layers: WorldLayers;
	/** The style the world asks to be drawn in: a reference, which may name one this app lacks. */
	style: string;
	/** What the world has tuned for itself: setting id to value. */
	settings: Record<string, number>;
	quarantined: Quarantined[];
}

interface DecodedOp {
	id: string;
	value: unknown;
	shape: Ring[];
	corridorM: number;
	roughness: number;
}

function readLayer(
	doc: Y.Doc,
	role: PaintLayerRole,
	quantum: number,
	quarantined: Quarantined[],
): DecodedOp[] {
	const ops: DecodedOp[] = [];
	const seen = new Set<string>();
	layerOps(doc, role).forEach((raw, index) => {
		const where = `paint/${role}/ops/${index}`;
		const parsed = PaintOpSchema.safeParse(raw);
		const value = parsed.success ? PaintValueSchemas[role].safeParse(parsed.data.value) : undefined;
		if (!parsed.success || !value?.success) {
			const issues = parsed.success ? (value?.error?.issues ?? []) : parsed.error.issues;
			quarantined.push({ where, reason: issues.map((issue) => issue.message).join('; ') });
			return;
		}
		// A stroke is its id: clients that add the same one at once (a migration) add it once.
		if (seen.has(parsed.data.id)) return;
		seen.add(parsed.data.id);
		try {
			const { rings } = decodeRings(parsed.data.geom, quantum);
			ops.push({
				id: parsed.data.id,
				value: value.data,
				shape: rings,
				corridorM: parsed.data.corridor * quantum,
				roughness: parsed.data.roughness,
			});
		} catch (error) {
			quarantined.push({ where, reason: error instanceof Error ? error.message : String(error) });
		}
	});
	return ops;
}

function classOf(value: unknown, key: 'relief' | 'cover'): string | null {
	return value === null ? null : String((value as Record<string, unknown>)[key]);
}

function readSettings(doc: Y.Doc, quarantined: Quarantined[]): Record<string, number> {
	const settings: Record<string, number> = {};
	settingsMap(doc).forEach((raw, id) => {
		const value = SettingValueSchema.safeParse(raw);
		if (SettingIdSchema.safeParse(id).success && value.success) settings[id] = value.data;
		else quarantined.push({ where: `settings/${id}`, reason: 'Expected a finite number' });
	});
	return settings;
}

export function readWorld(doc: Y.Doc): WorldRead {
	const meta = readMeta(doc);
	const { quantum } = meta.surface;
	const quarantined: Quarantined[] = [];
	const surface: SurfaceOp[] = readLayer(doc, 'surface', quantum, quarantined).map((op) => ({
		...op,
		value: (op.value as { surface: SurfaceOp['value'] }).surface,
	}));
	const area = (role: 'relief' | 'cover'): AreaOp[] =>
		readLayer(doc, role, quantum, quarantined).map((op) => ({
			...op,
			value: classOf(op.value, role),
		}));
	return {
		layers: { surface, relief: area('relief'), cover: area('cover') },
		style: meta.defaultStyle,
		settings: readSettings(doc, quarantined),
		quarantined,
	};
}
