// Geometry stored in the document (DATA_MODEL §3): integer world units, delta + varint encoded.
//   [u8 formatVersion][u8 kind][varint ringCount] per ring: [varint pointCount][x0][y0][dx][dy]...
import type { Ring } from '@map/scene';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';

export const GEOMETRY_FORMAT_VERSION = 1;

export const GeometryKind = { point: 0, path: 1, polygon: 2 } as const;
export type GeometryKind = (typeof GeometryKind)[keyof typeof GeometryKind];

export class GeometryFormatError extends Error {}

/** A point's two coordinate deltas take a byte each at the least. */
const MIN_POINT_BYTES = 2;

function toUnits(meters: number, quantumM: number): number {
	return Math.round(meters / quantumM);
}

/** Encodes rings given in world meters. */
export function encodeRings(
	rings: readonly Ring[],
	kind: GeometryKind,
	quantumM: number,
): Uint8Array {
	const encoder = encoding.createEncoder();
	encoding.writeUint8(encoder, GEOMETRY_FORMAT_VERSION);
	encoding.writeUint8(encoder, kind);
	encoding.writeVarUint(encoder, rings.length);
	for (const ring of rings) {
		const points = ring.length / 2;
		encoding.writeVarUint(encoder, points);
		let lastX = 0;
		let lastY = 0;
		for (let i = 0; i < points; i++) {
			const x = toUnits(ring[i * 2] ?? 0, quantumM);
			const y = toUnits(ring[i * 2 + 1] ?? 0, quantumM);
			encoding.writeVarInt(encoder, x - lastX);
			encoding.writeVarInt(encoder, y - lastY);
			lastX = x;
			lastY = y;
		}
	}
	return encoding.toUint8Array(encoder);
}

export interface DecodedGeometry {
	kind: GeometryKind;
	/** Rings in world meters. */
	rings: Ring[];
}

export function decodeRings(bytes: Uint8Array, quantumM: number): DecodedGeometry {
	const decoder = decoding.createDecoder(bytes);
	const version = decoding.readUint8(decoder);
	if (version !== GEOMETRY_FORMAT_VERSION) {
		throw new GeometryFormatError(`Unsupported geometry format ${version}`);
	}
	const kind = decoding.readUint8(decoder) as GeometryKind;
	if (!Object.values(GeometryKind).includes(kind))
		throw new GeometryFormatError(`Unknown kind ${kind}`);
	const ringCount = decoding.readVarUint(decoder);
	const rings: Ring[] = [];
	for (let r = 0; r < ringCount; r++) {
		const points = decoding.readVarUint(decoder);
		// A count is checked against the bytes left before room is made for it: a few bytes from a
		// shared document must not have every reader allocate gigabytes.
		if (points * MIN_POINT_BYTES > decoder.arr.length - decoder.pos) {
			throw new GeometryFormatError(`${points} points in fewer bytes than they need`);
		}
		const ring = new Float64Array(points * 2);
		let x = 0;
		let y = 0;
		for (let i = 0; i < points; i++) {
			x += decoding.readVarInt(decoder);
			y += decoding.readVarInt(decoder);
			ring[i * 2] = x * quantumM;
			ring[i * 2 + 1] = y * quantumM;
		}
		rings.push(ring);
	}
	if (decoding.hasContent(decoder)) throw new GeometryFormatError('Trailing bytes');
	return { kind, rings };
}
