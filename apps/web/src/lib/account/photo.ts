// An account's uploaded photo (PLAN D54), as the page prepares it and the server takes it: a
// square WebP image of one size, cropped and scaled in the browser, kept in R2 and served from
// MapKiln's own address. Read by the page and the server alike.

import { couldNot } from '../failures';

export const PHOTO = {
	/** The photo's side: the largest avatar is 96 points, so 192 pixels on a dense screen, under it. */
	sidePx: 256,
	imageType: 'image/webp',
	extension: 'webp',
	quality: 0.85,
	/** The most an upload may weigh: a 256 pixel WebP photo comes far under it. */
	maxBytes: 131_072,
} as const;

export const PHOTO_API = '/api/account/photo';
/** The changes of photo a day, as `private.photo_changes_per_day()` counts them. */
export const PHOTO_CHANGES_PER_DAY = 5;

/** Where a photo's key, `avatars/<account>/<name>.webp`, is served. */
export function photoUrl(key: string): string {
	return `/api/${key}`;
}

export const PHOTO_REFUSALS = ['photoChanges', 'invalid', 'failed'] as const;
export type PhotoRefusal = (typeof PHOTO_REFUSALS)[number];

export const PHOTO_MESSAGES: Record<PhotoRefusal, string> = {
	photoChanges: `You can change your photo ${PHOTO_CHANGES_PER_DAY} times a day. Try again tomorrow.`,
	invalid: 'That file could not be read as a photo. Choose a JPEG, PNG or WebP image.',
	failed: couldNot('save the photo'),
};

export function isPhotoRefusal(value: unknown): value is PhotoRefusal {
	return PHOTO_REFUSALS.some((refusal) => refusal === value);
}
