// The only way to change a world (D25). Each command validates its input and applies exactly
// one transaction tagged with the session's origin, so one gesture is one undo step for its
// author only.
import type { SurfaceValue } from '@map/engine';
import type { Ring } from '@map/scene';
import * as Y from 'yjs';
import { encodeRings, GeometryKind } from './geometry';
import { MAX_ROUGHNESS, type PaintOpRecord } from './schema';
import { readMeta, surfaceOps } from './world';

const MIN_RING_COORDINATES = 6;

export class InvalidCommandError extends Error {}

export interface Session {
	doc: Y.Doc;
	userId: string;
	/** Transaction origin for this session's edits; the undo manager tracks only these. */
	origin: object;
	undo: Y.UndoManager;
}

export function createSession(doc: Y.Doc, userId: string): Session {
	const origin = { userId };
	const undo = new Y.UndoManager(surfaceOps(doc), {
		trackedOrigins: new Set([origin]),
		captureTimeout: 0,
	});
	return { doc, userId, origin, undo };
}

export interface PaintStroke {
	value: SurfaceValue;
	/** Rings in world meters, painted together (nonzero). */
	shape: readonly Ring[];
	corridorM: number;
	roughness: number;
	/** Wall-clock time in ms; passed in so commands stay deterministic in tests. */
	now: number;
	id: string;
}

export function paintStroke(session: Session, stroke: PaintStroke): void {
	const rings = stroke.shape.filter((ring) => ring.length >= MIN_RING_COORDINATES);
	if (rings.length === 0) throw new InvalidCommandError('A stroke needs at least one ring');
	if (!Number.isFinite(stroke.corridorM) || stroke.corridorM < 0) {
		throw new InvalidCommandError('Corridor must be a non-negative distance');
	}
	if (!(stroke.roughness >= 0 && stroke.roughness <= MAX_ROUGHNESS)) {
		throw new InvalidCommandError(`Roughness must be between 0 and ${MAX_ROUGHNESS}`);
	}
	const { quantum } = readMeta(session.doc).surface;
	const record: PaintOpRecord = {
		id: stroke.id,
		value: { surface: stroke.value },
		geom: encodeRings(rings, GeometryKind.polygon, quantum),
		corridor: Math.round(stroke.corridorM / quantum),
		roughness: stroke.roughness,
		by: session.userId,
		editedAt: stroke.now,
	};
	session.doc.transact(() => surfaceOps(session.doc).push([record]), session.origin);
}
