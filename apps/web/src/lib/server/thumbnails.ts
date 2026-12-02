// A world's thumbnail in R2 (PLAN D70, D101): the picture its owner's browser drew, written and
// read under the owner's own session, so Postgres decides who it is. No one else is shown it.

import type { ColorScheme } from '@map/scene';
import { thumbnailKey, thumbnailObject } from '@map/sync';
import type { SupabaseClient } from '@supabase/supabase-js';
import { THUMBNAIL, THUMBNAIL_SCHEMES } from '../worlds/thumbnails';

/** What of R2 the thumbnails use. */
export type Blobs = Pick<R2Bucket, 'put' | 'get' | 'delete'>;

export interface ThumbnailUpload {
	drawnAtMs: number;
	pictures: Record<ColorScheme, Uint8Array>;
}

const RIFF = 'RIFF';
const WEBP = 'WEBP';
const WEBP_TAG_AT = 8;
const TAG_LENGTH = 4;

function isWebp(bytes: Uint8Array): boolean {
	const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + TAG_LENGTH));
	return tag(0) === RIFF && tag(WEBP_TAG_AT) === WEBP;
}

/** The pictures an upload carries, or none where it is not one WebP image per scheme. */
export async function readUpload(form: FormData): Promise<ThumbnailUpload | undefined> {
	const drawnAtMs = Number(form.get(THUMBNAIL.drawnAtField));
	if (!Number.isSafeInteger(drawnAtMs) || drawnAtMs <= 0) return undefined;
	const pictures: Partial<Record<ColorScheme, Uint8Array>> = {};
	for (const scheme of THUMBNAIL_SCHEMES) {
		const file = form.get(scheme);
		if (!(file instanceof Blob) || file.size > THUMBNAIL.maxBytes) return undefined;
		const bytes = new Uint8Array(await file.arrayBuffer());
		if (!isWebp(bytes)) return undefined;
		pictures[scheme] = bytes;
	}
	return { drawnAtMs, pictures: pictures as Record<ColorScheme, Uint8Array> };
}

/** The world as its owner lists it; none for anyone else. */
async function ownWorld(
	supabase: SupabaseClient,
	worldId: string,
): Promise<{ thumbnailKey: string | null } | undefined> {
	const { data, error } = await supabase.rpc('my_worlds').eq('id', worldId);
	const row = (data as { role: string; thumbnail_key: string | null }[] | null)?.[0];
	if (error || row?.role !== 'owner') return undefined;
	return { thumbnailKey: row.thumbnail_key };
}

async function remove(blobs: Blobs, key: string): Promise<void> {
	await blobs.delete(THUMBNAIL_SCHEMES.map((scheme) => thumbnailObject(key, scheme)));
}

/**
 * Keeps a world's new thumbnail, for its owner alone: written to R2 before the world names it, so
 * a reader never finds it missing, and the one it replaces deleted after.
 */
export async function storeThumbnail(
	blobs: Blobs,
	supabase: SupabaseClient,
	worldId: string,
	upload: ThumbnailUpload,
): Promise<boolean> {
	if (!(await ownWorld(supabase, worldId))) return false;
	const key = thumbnailKey(worldId, upload.drawnAtMs);
	await Promise.all(
		THUMBNAIL_SCHEMES.map((scheme) =>
			blobs.put(thumbnailObject(key, scheme), upload.pictures[scheme], {
				httpMetadata: { contentType: THUMBNAIL.imageType },
			}),
		),
	);
	const { data: unnamed, error } = await supabase.rpc('set_thumbnail', {
		p_world_id: worldId,
		p_drawn_at_ms: upload.drawnAtMs,
	});
	if (error) {
		await remove(blobs, key);
		return false;
	}
	if (typeof unnamed === 'string') await remove(blobs, unnamed);
	return true;
}

/** A world's thumbnail in one scheme, for its owner; none for anyone else, or before it has one. */
export async function readThumbnail(
	blobs: Blobs,
	supabase: SupabaseClient,
	worldId: string,
	scheme: ColorScheme,
): Promise<{ key: string; body: R2ObjectBody } | undefined> {
	const key = (await ownWorld(supabase, worldId))?.thumbnailKey;
	if (!key) return undefined;
	const body = await blobs.get(thumbnailObject(key, scheme));
	return body ? { key, body } : undefined;
}
