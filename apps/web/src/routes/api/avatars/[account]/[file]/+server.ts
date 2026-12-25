// An account's photo (PLAN D54), for anyone it is shown to, and only while it is shown: hiding a
// photo keeps it for the switch back, so its address is asked of Postgres each time. A browser keeps
// it a day, which is as long as a hidden photo may still show there, and then asks whether the one
// it has still stands.

import { env } from 'cloudflare:workers';
import { accountPhotoKey } from '@map/sync';
import { PHOTO } from '#lib/account/photo.js';
import { photoServed } from '#lib/server/photos.js';
import { anonSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

const NOT_FOUND = 404;
const DAY_S = 24 * 60 * 60;
const KEPT = `public, max-age=${DAY_S}`;
const ACCOUNT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FILE = new RegExp(`^([A-Za-z0-9_-]{22})\\.${PHOTO.extension}$`);

export const GET: RequestHandler = async ({ params }) => {
	const name = FILE.exec(params.file)?.[1];
	if (!env.BLOBS || !ACCOUNT.test(params.account) || !name)
		return new Response(null, { status: NOT_FOUND });
	const key = accountPhotoKey(params.account, name, PHOTO.extension);
	const supabase = anonSupabase();
	if (!supabase) return new Response(null, { status: NOT_FOUND });
	const [served, found] = await Promise.all([
		photoServed(supabase, params.account, key),
		env.BLOBS.get(key),
	]);
	if (!served || !found) {
		await found?.body.cancel();
		return new Response(null, { status: NOT_FOUND });
	}
	return new Response(found.body, {
		headers: {
			'content-type': PHOTO.imageType,
			'cache-control': KEPT,
			'x-content-type-options': 'nosniff',
			etag: found.httpEtag,
		},
	});
};
