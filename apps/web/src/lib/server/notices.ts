// A copyright notice on the server (PLAN D92): each address held to a few a minute by
// Cloudflare's rate limiter before Postgres is asked, since the form is open to anyone.

import { type CopyrightNotice, NOTICE_MESSAGES } from '../copyright/notices';
import type { Supabase } from '../supabase/types';
import { worldNamedBy } from '../worlds/links';
import type { Limiter } from './codes';

/** Postgres's SQLSTATE where no world is at the address (`no_data_found`). */
const NOTHING = 'P0002';
/** The hint Postgres gives where a world holds as many waiting notices as it may. */
const WAITING = 'waiting';
const HTTP = { ok: 200, notFound: 404, conflict: 409, tooMany: 429, failed: 500 } as const;

export interface NoticeAnswer {
	status: number;
	body: { message?: string };
}

export async function noticeFor(
	supabase: Supabase,
	limiter: Limiter,
	address: string,
	notice: CopyrightNotice,
): Promise<NoticeAnswer> {
	const limit = await limiter.limit({ key: `address:${address}` });
	if (!limit.success) return { status: HTTP.tooMany, body: { message: NOTICE_MESSAGES.tooFast } };
	const worldId = worldNamedBy(notice.world);
	if (!worldId) return { status: HTTP.notFound, body: { message: NOTICE_MESSAGES.noWorld } };
	const { error } = await supabase.rpc('file_copyright_notice', {
		p_world_id: worldId,
		p_work: notice.work,
		p_infringing: notice.infringing,
		p_name: notice.name,
		p_email: notice.email,
		p_address: notice.address,
		p_phone: notice.phone,
		p_signature: notice.signature,
	});
	if (!error) return { status: HTTP.ok, body: {} };
	if (error.code === NOTHING) {
		return { status: HTTP.notFound, body: { message: NOTICE_MESSAGES.noWorld } };
	}
	if (error.hint === WAITING) {
		return { status: HTTP.conflict, body: { message: NOTICE_MESSAGES.waiting } };
	}
	return { status: HTTP.failed, body: { message: NOTICE_MESSAGES.failed } };
}
