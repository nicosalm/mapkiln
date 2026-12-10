// Copyright notices and the answers to them (PLAN D92). A notice that a world infringes comes
// from anyone, with an account or without, through the app's server, which holds each address to
// a few a minute. A counter-notice comes from the owner of a world taken down for copyright.
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { NOTICE_LINE_MAX_LENGTH, NOTICE_TEXT_MAX_LENGTH } from '../account/limits';
import { check } from '../worlds/cloud';
import { worldNamedBy } from '../worlds/links';

export const NOTICES_API = '/api/copyright/notices';
/** Where a world's owner answers a takedown: the copyright policy's form for it. */
export const COUNTER_NOTICE_HREF = '/copyright#counter';

const line = z.string().trim().max(NOTICE_LINE_MAX_LENGTH);
const text = z.string().trim().max(NOTICE_TEXT_MAX_LENGTH);

/** A notice as the form sends it, the world named by its address as it was pasted. */
export const NoticeSchema = z.object({
	world: z.string().refine((address) => worldNamedBy(address) !== undefined),
	work: text.min(1),
	infringing: text.min(1),
	name: line.min(1),
	email: line.regex(/^[^@\s]+@[^@\s]+$/),
	address: text,
	phone: line,
	signature: line.min(1),
});
export type CopyrightNotice = z.infer<typeof NoticeSchema>;

/** An owner's answer: who they are and where to serve them, signed. */
export const CounterNoticeSchema = z.object({
	name: line.min(1),
	address: text.min(1),
	phone: line.min(1),
	signature: line.min(1),
});
export type CounterNotice = z.infer<typeof CounterNoticeSchema>;

/** What the server says of a notice it did not take. */
export const NOTICE_MESSAGES = {
	invalid: 'Fill in every part, and give the world’s address as its link shows it.',
	noWorld: 'No world is at that address.',
	waiting:
		'This world already has notices waiting for review. Write to the designated agent instead.',
	tooFast: 'Too many notices at once. Wait a minute, then send it again.',
	failed: 'The notice was not sent. Try again.',
} as const;

/** Sends a notice; what to say where it was not taken. */
export async function sendNotice(
	notice: CopyrightNotice,
	send: typeof fetch = fetch,
): Promise<{ message: string } | undefined> {
	const response = await send(NOTICES_API, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(notice),
	}).catch(() => undefined);
	if (response?.ok) return undefined;
	const body = (await response?.json().catch(() => undefined)) as { message?: string } | undefined;
	return { message: body?.message ?? NOTICE_MESSAGES.failed };
}

/** A world of the person signed in that stands taken down for copyright. */
export interface CopyrightTakedown {
	worldId: string;
	worldName: string;
	reason: string;
	takenAtMs: number;
	/** When its owner answered it; none until they have. */
	counteredAtMs?: number;
}

interface TakedownRow {
	world_id: string;
	world_name: string;
	reason: string;
	taken_at: string;
	countered_at: string | null;
}

/** The copyright takedowns the person signed in may answer, the latest first. */
export async function myCopyrightTakedowns(client: SupabaseClient): Promise<CopyrightTakedown[]> {
	const rows = check<TakedownRow[] | null>(await client.rpc('my_copyright_takedowns'));
	return (rows ?? []).map((row) => ({
		worldId: row.world_id,
		worldName: row.world_name,
		reason: row.reason,
		takenAtMs: Date.parse(row.taken_at),
		counteredAtMs: row.countered_at ? Date.parse(row.countered_at) : undefined,
	}));
}

/** Answers the copyright takedown of a world the person signed in owns. */
export async function fileCounterNotice(
	client: SupabaseClient,
	worldId: string,
	counter: CounterNotice,
): Promise<void> {
	check(
		await client.rpc('file_counter_notice', {
			p_world_id: worldId,
			p_name: counter.name,
			p_address: counter.address,
			p_phone: counter.phone,
			p_signature: counter.signature,
		}),
	);
}
