// The gallery's flags and the copyright notices as the admin area reviews them (PLAN D86, D92),
// through the service role: the worlds with either waiting, those taken down, and what an admin
// does about them.

import { z } from 'zod';
import { ADMIN_PAGE_ROWS } from '../../admin/paging';
import { FLAG_KINDS } from '../../gallery/flags';
import type { Page } from '../../paging';
import { ACCOUNT_REPORT_KINDS } from '../../reports/reports';
import type { Supabase } from '../../supabase/types';
import { pageSchema } from './accounts';

/** A copyright notice as it was sent (PLAN D92): the claim, who makes it and how to reach them. */
const NoticeSchema = z.object({
	work: z.string(),
	infringing: z.string(),
	name: z.string(),
	email: z.string(),
	address: z.string().optional(),
	phone: z.string().optional(),
	signature: z.string(),
});

const FlaggedSchema = z.object({
	id: z.uuid(),
	name: z.string(),
	visibility: z.enum(['private', 'link', 'listed']),
	/** Already taken down, so what waits on it can only be dismissed. */
	takenDown: z.boolean(),
	ownerId: z.uuid(),
	ownerName: z.string().nullable(),
	/** How many of its flags are open; `flags` holds the newest of them. */
	flagCount: z.number(),
	flags: z.array(
		z.object({
			id: z.uuid(),
			kind: z.enum(FLAG_KINDS),
			note: z.string().nullable(),
			/** Set where it is a copyright notice, not a flag from the gallery. */
			notice: NoticeSchema.nullable(),
			createdAt: z.string(),
		}),
	),
});

export const TAKEDOWN_KINDS = ['policy', 'copyright'] as const;
export type TakedownKind = (typeof TAKEDOWN_KINDS)[number];

const CounterSchema = z.object({
	name: z.string(),
	address: z.string(),
	phone: z.string(),
	signature: z.string(),
});

const TakenDownSchema = z.object({
	id: z.uuid(),
	name: z.string(),
	ownerId: z.uuid(),
	ownerName: z.string().nullable(),
	reason: z.string(),
	takenAt: z.string().nullable(),
	kind: z.enum(TAKEDOWN_KINDS).nullable(),
	/** The strikes that stand against its owner, where it was taken down for copyright. */
	strikes: z.number().nullable(),
	/** When its owner answered with a counter-notice, the answer, and when staff sent it on. */
	counteredAt: z.string().nullable(),
	counter: CounterSchema.nullable(),
	counterSentAt: z.string().nullable(),
});

export type FlaggedWorld = z.infer<typeof FlaggedSchema>;
export type TakenDownWorld = z.infer<typeof TakenDownSchema>;

/** The worlds with flags still waiting, the one flagged last first, a page at a time. */
export async function flaggedWorlds(
	service: Supabase,
	pageIndex: number,
	rows = ADMIN_PAGE_ROWS,
): Promise<Page<FlaggedWorld>> {
	const { data, error } = await service.rpc('admin_flagged', {
		p_limit: rows,
		p_offset: pageIndex * rows,
	});
	if (error) throw new Error(error.message);
	return pageSchema(FlaggedSchema).parse(data);
}

/** How many worlds have flags waiting, for the admin area's tabs. */
export async function waitingFlags(service: Supabase): Promise<number> {
	return (await flaggedWorlds(service, 0, 0)).total;
}

/** The worlds taken down now, the last taken down first, a page at a time. */
export async function takenDownWorlds(
	service: Supabase,
	pageIndex: number,
): Promise<Page<TakenDownWorld>> {
	const { data, error } = await service.rpc('admin_taken_down', {
		p_limit: ADMIN_PAGE_ROWS,
		p_offset: pageIndex * ADMIN_PAGE_ROWS,
	});
	if (error) throw new Error(error.message);
	return pageSchema(TakenDownSchema).parse(data);
}

/** Closes a world's waiting flags with nothing done; how many it closed. */
export async function dismissFlags(
	service: Supabase,
	worldId: string,
	adminId: string,
): Promise<number> {
	const { data, error } = await service.rpc('admin_dismiss_reports', {
		p_world: worldId,
		p_admin: adminId,
	});
	if (error) throw new Error(error.message);
	return z.number().parse(data);
}

const ReportedSchema = z.object({
	id: z.uuid(),
	displayName: z.string().nullable(),
	username: z.string(),
	photo: z.string().nullable(),
	reports: z.array(
		z.object({
			kind: z.enum(ACCOUNT_REPORT_KINDS),
			note: z.string().nullable(),
			createdAt: z.string(),
		}),
	),
});
export type ReportedAccount = z.infer<typeof ReportedSchema>;

/** The accounts with reports waiting, the one reported last first, a page at a time (PLAN D130). */
export async function reportedAccounts(
	service: Supabase,
	pageIndex: number,
): Promise<Page<ReportedAccount>> {
	const { data, error } = await service.rpc('admin_reported_accounts', {
		p_limit: ADMIN_PAGE_ROWS,
		p_offset: pageIndex * ADMIN_PAGE_ROWS,
	});
	if (error) throw new Error(error.message);
	return pageSchema(ReportedSchema).parse(data);
}

/** Closes an account's waiting reports with nothing more done; how many it closed. */
export async function dismissAccountReports(
	service: Supabase,
	accountId: string,
	adminId: string,
): Promise<number> {
	const { data, error } = await service.rpc('admin_dismiss_account_reports', {
		p_account: accountId,
		p_admin: adminId,
	});
	if (error) throw new Error(error.message);
	return z.number().parse(data);
}

const TakenSchema = z.object({
	ownerId: z.uuid(),
	ownerEmail: z.string().nullable(),
	worldName: z.string(),
	/** The copyright strikes that now stand against the owner, and whether they close the account. */
	strikes: z.number(),
	closes: z.boolean(),
});

/**
 * Takes a world down, for a breach of the terms or, for the notice an admin reviewed, for
 * copyright, which is a strike against its owner; what the owner's email needs to say so. Only
 * that notice's sender is sent the owner's counter-notice.
 */
export async function takeDown(
	service: Supabase,
	worldId: string,
	adminId: string,
	reason: string,
	takedown: { kind: 'policy' } | { kind: 'copyright'; notice: string },
): Promise<z.infer<typeof TakenSchema>> {
	const { data, error } = await service.rpc('admin_take_down', {
		p_world: worldId,
		p_admin: adminId,
		p_reason: reason,
		p_kind: takedown.kind,
		p_notice: takedown.kind === 'copyright' ? takedown.notice : null,
	});
	if (error) throw new Error(error.message);
	return TakenSchema.parse(data);
}

const CounterNoticeSchema = z.object({
	worldName: z.string(),
	counteredAt: z.string(),
	counter: CounterSchema,
	claimants: z.array(z.string()),
});

/** A world's counter-notice, with whom to send it on to; none where no answer waits. */
export async function counterNotice(
	service: Supabase,
	worldId: string,
): Promise<z.infer<typeof CounterNoticeSchema> | undefined> {
	const { data, error } = await service.rpc('admin_counter_notice', { p_world: worldId });
	if (error) throw new Error(error.message);
	return data === null ? undefined : CounterNoticeSchema.parse(data);
}

/** Marks a world's counter-notice as sent on. */
export async function markCounterSent(service: Supabase, worldId: string): Promise<void> {
	const { error } = await service.rpc('admin_mark_counter_sent', { p_world: worldId });
	if (error) throw new Error(error.message);
}

/** Whether a world has flags or notices on it, waiting or acted on: what the queue may open. */
export async function hasReports(service: Supabase, worldId: string): Promise<boolean> {
	const { count, error } = await service
		.from('reports')
		.select('id', { count: 'exact', head: true })
		.eq('world_id', worldId);
	if (error) throw new Error(error.message);
	return (count ?? 0) > 0;
}

/** Lifts a world's takedown, so its owner may share it again; false where it was not taken down. */
export async function liftTakedown(service: Supabase, worldId: string): Promise<boolean> {
	const { data, error } = await service.rpc('admin_lift_takedown', { p_world: worldId });
	if (error) throw new Error(error.message);
	return data === true;
}
