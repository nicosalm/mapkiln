// An account's photo (PLAN D54), for anyone it is shown to: its address names one photo for good,
// each upload taking a name of its own, so it is kept as long as a browser likes.

import { env } from 'cloudflare:workers';
import { accountPhotoKey } from '@map/sync';
import { PHOTO } from '#lib/account/photo.js';
import type { RequestHandler } from './$types';

const NOT_FOUND = 404;
const YEAR_S = 365 * 24 * 60 * 60;
const KEPT = `public, max-age=${YEAR_S}, immutable`;
const ACCOUNT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FILE = new RegExp(`^([A-Za-z0-9_-]{22})\\.${PHOTO.extension}$`);

export const GET: RequestHandler = async ({ params }) => {
	const name = FILE.exec(params.file)?.[1];
	if (!env.BLOBS || !ACCOUNT.test(params.account) || !name)
		return new Response(null, { status: NOT_FOUND });
	const found = await env.BLOBS.get(accountPhotoKey(params.account, name, PHOTO.extension));
	if (!found) return new Response(null, { status: NOT_FOUND });
	return new Response(found.body, {
		headers: {
			'content-type': PHOTO.imageType,
			'cache-control': KEPT,
			'x-content-type-options': 'nosniff',
		},
	});
};
