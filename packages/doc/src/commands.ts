// The only way to change a world (D25). Each command validates its input and applies exactly
// one transaction tagged with the session's origin, so one gesture is one undo step for its
// author only.
import type { SurfaceValue } from '@map/engine';
import type { Ring } from '@map/scene';
import * as Y from 'yjs';
import { encodeRings, GeometryKind } from './geometry';
import {
	MAX_ROUGHNESS,
	type PaintLayerRole,
	type PaintOpRecord,
	SettingIdSchema,
	SettingValueSchema,
	StyleRefSchema,
} from './schema';
import { layerOps, META_KEYS, metaMap, ROOT, readMeta, settingsMap } from './world';

const MIN_RING_COORDINATES = 6;
/** Room for the longest class ids packs use, with margin. */
const MAX_CLASS_ID_LENGTH = 64;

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
	const undo = new Y.UndoManager(
		[
			doc.getMap(ROOT.paint),
			doc.getMap(ROOT.features),
			doc.getMap(ROOT.entities),
			settingsMap(doc),
			// Only what a session's own commands write here is undone: the style, never the schema.
			metaMap(doc),
		],
		{ trackedOrigins: new Set([origin]), captureTimeout: 0 },
	);
	return { doc, userId, origin, undo };
}

/** What a stroke paints: land or water on the surface, or a class (null clears) on an area layer. */
export type PaintTarget =
	| { layer: 'surface'; value: SurfaceValue }
	| { layer: 'relief' | 'cover'; value: string | null };

export interface PaintStroke {
	target: PaintTarget;
	/** Rings in world meters, painted together (nonzero). */
	shape: readonly Ring[];
	corridorM: number;
	roughness: number;
	/** Wall-clock time in ms; passed in so commands stay deterministic in tests. */
	now: number;
	id: string;
}

function encodeValue(target: PaintTarget): PaintOpRecord['value'] {
	switch (target.layer) {
		case 'surface':
			return { surface: target.value };
		case 'relief':
			return target.value === null ? null : { relief: target.value };
		case 'cover':
			return target.value === null ? null : { cover: target.value };
	}
}

function validTarget(target: PaintTarget): boolean {
	if (target.layer === 'surface') return target.value === 'land' || target.value === 'water';
	return (
		target.value === null ||
		(typeof target.value === 'string' &&
			target.value.length > 0 &&
			target.value.length <= MAX_CLASS_ID_LENGTH)
	);
}

export function paintStroke(session: Session, stroke: PaintStroke): void {
	const rings = stroke.shape.filter((ring) => ring.length >= MIN_RING_COORDINATES);
	if (rings.length === 0) throw new InvalidCommandError('A stroke needs at least one ring');
	if (!validTarget(stroke.target)) throw new InvalidCommandError('Unknown paint value');
	if (!Number.isFinite(stroke.corridorM) || stroke.corridorM < 0) {
		throw new InvalidCommandError('Corridor must be a non-negative distance');
	}
	if (!(stroke.roughness >= 0 && stroke.roughness <= MAX_ROUGHNESS)) {
		throw new InvalidCommandError(`Roughness must be between 0 and ${MAX_ROUGHNESS}`);
	}
	const { quantum } = readMeta(session.doc).surface;
	const record: PaintOpRecord = {
		id: stroke.id,
		value: encodeValue(stroke.target),
		geom: encodeRings(rings, GeometryKind.polygon, quantum),
		corridor: Math.round(stroke.corridorM / quantum),
		roughness: stroke.roughness,
		by: session.userId,
		editedAt: stroke.now,
	};
	const layer: PaintLayerRole = stroke.target.layer;
	session.doc.transact(() => layerOps(session.doc, layer).push([record]), session.origin);
}

export interface WorldSettingChange {
	/** The setting's id, as the packs list it. */
	id: string;
	/** Its new value, or null to go back to the packs' own. */
	value: number | null;
}

/**
 * Sets one of the world's own settings (PLAN D61), or clears it. Whether the id means
 * anything, and what range its value is kept to, is decided where settings are applied.
 */
export function setWorldSetting(session: Session, { id, value }: WorldSettingChange): void {
	if (!SettingIdSchema.safeParse(id).success) throw new InvalidCommandError('Unknown setting');
	if (value !== null && !SettingValueSchema.safeParse(value).success) {
		throw new InvalidCommandError('A setting is a finite number');
	}
	const settings = settingsMap(session.doc);
	session.doc.transact(() => {
		if (value === null) settings.delete(id);
		else settings.set(id, value);
	}, session.origin);
}

/**
 * Sets the style the world is drawn in (DATA_MODEL §4.1), as one undo step. Whether the
 * reference names a style this app has is decided where styles are resolved.
 */
export function setWorldStyle(session: Session, style: string): void {
	if (!StyleRefSchema.safeParse(style).success) throw new InvalidCommandError('Unknown style');
	const meta = metaMap(session.doc);
	if (meta.get(META_KEYS.defaultStyle) === style) return;
	session.doc.transact(() => meta.set(META_KEYS.defaultStyle, style), session.origin);
}
