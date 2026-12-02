// A world's thumbnail (PLAN D70, D101): the picture its owner's browser drew, kept in R2 so the
// owner's worlds page shows it in any browser. Only the owner sends or sees one; others' cards
// show what their own browser drew. Read by the page and the server alike.

import type { ColorScheme } from '@map/scene';
import { drawnAtOf } from '@map/sync';
import { PREVIEW, PREVIEW_SCHEMES } from './preview';

export const THUMBNAIL = {
	/** The most a picture may weigh: a 640 by 320 WebP comes far under it. */
	maxBytes: 524_288,
	imageType: PREVIEW.imageType,
	/** The upload's field for when the picture was drawn; each scheme's picture is under its name. */
	drawnAtField: 'drawnAt',
	/** Asks for the thumbnail drawn at that time, so an address names one picture for good. */
	versionParam: 'v',
} as const;

export const THUMBNAIL_SCHEMES = PREVIEW_SCHEMES;

export function thumbnailPath(worldId: string): string {
	return `/api/worlds/${worldId}/thumbnail`;
}

/** Where the owner's page reads a world's thumbnail in one scheme. */
export function thumbnailUrl(worldId: string, key: string, scheme: ColorScheme): string {
	return `${thumbnailPath(worldId)}/${scheme}?${THUMBNAIL.versionParam}=${drawnAtOf(key) ?? ''}`;
}
