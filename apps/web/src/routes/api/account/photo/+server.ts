// The signed-in account's photo (PLAN D54): an upload replaces it, and a delete removes it, the
// identicon standing in its place. What R2 keeps follows Postgres, which has the room delete the rest.

import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { PHOTO } from '#lib/account/photo.js';
import { declaresAtMost, TOO_LARGE } from '#lib/server/body.js';
import { storePhoto } from '#lib/server/photos.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

const HTTP = { noContent: 204, notFound: 404, invalid: 422, tooMany: 429, failed: 500 } as const;

export const PUT: RequestHandler = async ({ request, cookies }) => {
	const supabase = requestSupabase(cookies);
	const { data } = (await supabase?.auth.getClaims()) ?? { data: null };
	const accountId = data?.claims.sub;
	if (!supabase || !env.BLOBS || !accountId) return new Response(null, { status: HTTP.notFound });
	if (!declaresAtMost(request, PHOTO.maxBytes)) return new Response(null, { status: TOO_LARGE });
	const bytes = new Uint8Array(await request.arrayBuffer());
	const stored = await storePhoto(env.BLOBS, supabase, accountId, bytes);
	if ('key' in stored) return json({ photo: stored.key });
	const status = { invalid: HTTP.invalid, photoChanges: HTTP.tooMany, failed: HTTP.failed }[
		stored.refused
	];
	return json({ reason: stored.refused }, { status });
};

export const DELETE: RequestHandler = async ({ cookies }) => {
	const supabase = requestSupabase(cookies);
	if (!supabase) return new Response(null, { status: HTTP.notFound });
	const { error } = await supabase.rpc('remove_photo');
	return new Response(null, { status: error ? HTTP.failed : HTTP.noContent });
};
