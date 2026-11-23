// A minimal PNG encoder for embedding raster items in SVG: 8-bit RGBA, no filtering, zlib
// deflate. Enough for smooth tones; the format is fixed by the PNG specification.
import { zlibSync } from 'fflate';

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const BIT_DEPTH = 8;
const COLOR_TYPE_RGBA = 6;
const CHANNELS = 4;
const FILTER_NONE = 0;
const CRC_POLYNOMIAL = 0xedb88320;
const BYTE_BITS = 8;
const CHUNK_OVERHEAD = 12;
const HEADER_BYTES = 13;

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < BYTE_BITS; k++) c = c & 1 ? CRC_POLYNOMIAL ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
	let crc = 0xffffffff;
	for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> BYTE_BITS);
	return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
	const out = new Uint8Array(data.length + CHUNK_OVERHEAD);
	const view = new DataView(out.buffer);
	view.setUint32(0, data.length);
	for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
	out.set(data, 8);
	view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
	return out;
}

/** PNG bytes for `width` x `height` RGBA pixels, row by row from the top. */
export function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
	const header = new Uint8Array(HEADER_BYTES);
	const view = new DataView(header.buffer);
	view.setUint32(0, width);
	view.setUint32(4, height);
	header[8] = BIT_DEPTH;
	header[9] = COLOR_TYPE_RGBA;
	const rowBytes = width * CHANNELS;
	const raw = new Uint8Array((rowBytes + 1) * height);
	for (let y = 0; y < height; y++) {
		raw[y * (rowBytes + 1)] = FILTER_NONE;
		raw.set(rgba.subarray(y * rowBytes, (y + 1) * rowBytes), y * (rowBytes + 1) + 1);
	}
	const parts = [
		Uint8Array.from(SIGNATURE),
		chunk('IHDR', header),
		chunk('IDAT', zlibSync(raw)),
		chunk('IEND', new Uint8Array()),
	];
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		out.set(part, offset);
		offset += part.length;
	}
	return out;
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const SEXTET = 0x3f;

/** Standard base64 with padding, without relying on browser or Node globals. */
export function base64(bytes: Uint8Array): string {
	let out = '';
	for (let i = 0; i < bytes.length; i += 3) {
		const a = bytes[i] ?? 0;
		const b = bytes[i + 1] ?? 0;
		const c = bytes[i + 2] ?? 0;
		const triple = (a << 16) | (b << 8) | c;
		out += BASE64_ALPHABET[(triple >> 18) & SEXTET];
		out += BASE64_ALPHABET[(triple >> 12) & SEXTET];
		out += i + 1 < bytes.length ? BASE64_ALPHABET[(triple >> 6) & SEXTET] : '=';
		out += i + 2 < bytes.length ? BASE64_ALPHABET[triple & SEXTET] : '=';
	}
	return out;
}
