// An account's photo on the server (PLAN D54): an upload is taken only as a square WebP image of
// the one size the page prepares, while the day's changes last, stored in R2 under a new name
// before Postgres names it, and deleted again where Postgres refuses it. Postgres has the room
// delete the one it replaces. A photo is served only while it is the one its account shows.

import { accountPhotoKey } from '@map/sync';
import { PHOTO, type PhotoRefusal } from '../account/photo';
import type { Supabase } from '../supabase/types';

export type PhotoBlobs = Pick<R2Bucket, 'put' | 'delete'>;

const TAG_LENGTH = 4;
const RIFF_AT = 0;
const WEBP_AT = 8;
const CHUNK_AT = 12;
/** A lossy frame's size, after its 3-byte frame tag and 3-byte start code. */
const VP8_SIZE_AT = 26;
const VP8_START = [0x9d, 0x01, 0x2a];
const VP8_START_AT = 23;
/** A lossless image's size, packed after its 1-byte signature. */
const VP8L_SIGNATURE = 0x2f;
const VP8L_SIGNATURE_AT = 20;
const VP8L_SIZE_AT = 21;
/** An extended image's canvas, each side less one, in 24 bits. */
const VP8X_SIZE_AT = 24;
const FOURTEEN_BITS = 0x3fff;
const BYTE = 8;

const tagAt = (bytes: Uint8Array, at: number) =>
	String.fromCharCode(...bytes.subarray(at, at + TAG_LENGTH));
const uint16At = (bytes: Uint8Array, at: number) =>
	(bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << BYTE);
const uint24At = (bytes: Uint8Array, at: number) =>
	uint16At(bytes, at) | ((bytes[at + 2] ?? 0) << (2 * BYTE));

/** A WebP image's width and height, read from its first chunk; none for anything else. */
export function webpSize(bytes: Uint8Array): { widthPx: number; heightPx: number } | undefined {
	if (tagAt(bytes, RIFF_AT) !== 'RIFF' || tagAt(bytes, WEBP_AT) !== 'WEBP') return undefined;
	switch (tagAt(bytes, CHUNK_AT)) {
		case 'VP8 ':
			if (VP8_START.some((byte, at) => bytes[VP8_START_AT + at] !== byte)) return undefined;
			return {
				widthPx: uint16At(bytes, VP8_SIZE_AT) & FOURTEEN_BITS,
				heightPx: uint16At(bytes, VP8_SIZE_AT + 2) & FOURTEEN_BITS,
			};
		case 'VP8L': {
			if (bytes[VP8L_SIGNATURE_AT] !== VP8L_SIGNATURE) return undefined;
			const packed = uint24At(bytes, VP8L_SIZE_AT) | ((bytes[VP8L_SIZE_AT + 3] ?? 0) << (3 * BYTE));
			return {
				widthPx: (packed & FOURTEEN_BITS) + 1,
				heightPx: ((packed >>> 14) & FOURTEEN_BITS) + 1,
			};
		}
		case 'VP8X':
			return {
				widthPx: uint24At(bytes, VP8X_SIZE_AT) + 1,
				heightPx: uint24At(bytes, VP8X_SIZE_AT + 3) + 1,
			};
		default:
			return undefined;
	}
}

/** Whether the bytes are a photo as the page prepares one. */
export function isPhoto(bytes: Uint8Array): boolean {
	if (bytes.byteLength > PHOTO.maxBytes) return false;
	const size = webpSize(bytes);
	return size?.widthPx === PHOTO.sidePx && size.heightPx === PHOTO.sidePx;
}

/** A name of its own for each photo, so an address once shown never changes what it shows. */
function freshName(): string {
	const NAME_BYTES = 16;
	const random = crypto.getRandomValues(new Uint8Array(NAME_BYTES));
	return btoa(String.fromCharCode(...random))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replace(/=+$/, '');
}

/**
 * Keeps an account's new photo: stored before Postgres names it, so a reader never finds it
 * missing, and deleted again if Postgres refuses it (a day's changes used up). The key, or why
 * there is none.
 */
export async function storePhoto(
	blobs: PhotoBlobs,
	supabase: Supabase,
	accountId: string,
	bytes: Uint8Array,
): Promise<{ key: string } | { refused: PhotoRefusal }> {
	if (!isPhoto(bytes)) return { refused: 'invalid' };
	const left = await supabase.rpc('photo_change_left');
	if (left.error) return { refused: 'failed' };
	if (left.data !== true) return { refused: 'photoChanges' };
	const key = accountPhotoKey(accountId, freshName(), PHOTO.extension);
	await blobs.put(key, bytes, { httpMetadata: { contentType: PHOTO.imageType } });
	const { error } = await supabase.rpc('set_photo', { p_key: key });
	if (!error) return { key };
	await blobs.delete(key);
	return { refused: error.hint === 'photoChanges' ? 'photoChanges' : 'failed' };
}

/** Whether the photo at a key is the one its account shows: a hidden one keeps its address. */
export async function photoServed(
	supabase: Supabase,
	accountId: string,
	key: string,
): Promise<boolean> {
	const { data, error } = await supabase.rpc('photo_shown_key', { p_account: accountId });
	return !error && data === key;
}
