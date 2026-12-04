// The gallery's flags as the admin area reviews them (PLAN D86, D92), through the service role:
// the worlds flagged and not yet reviewed, those taken down, and what an admin does about them.
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { ADMIN_PAGE_ROWS } from '../../admin/paging';
import { FLAG_KINDS } from '../../gallery/flags';
import type { Page } from '../../paging';
import { pageSchema } from './accounts';

const FlaggedSchema = z.object({
	id: z.uuid(),
	name: z.string(),
	visibility: z.enum(['private', 'link', 'listed']),
	ownerId: z.uuid(),
	ownerName: z.string().nullable(),
	/** How many of its flags are open; `flags` holds the newest of them. */
	flagCount: z.number(),
	flags: z.array(
		z.object({
			id: z.uuid(),
			kind: z.enum(FLAG_KINDS),
			note: z.string().nullable(),
			createdAt: z.string(),
		}),
	),
});

const TakenDownSchema = z.object({
	id: z.uuid(),
	name: z.string(),
	ownerId: z.uuid(),
	ownerName: z.string().nullable(),
	reason: z.string(),
	takenAt: z.string().nullable(),
});

export type FlaggedWorld = z.infer<typeof FlaggedSchema>;
export type TakenDownWorld = z.infer<typeof TakenDownSchema>;

/** The worlds with flags still waiting, the one flagged last first, a page at a time. */
export async function flaggedWorlds(
	service: SupabaseClient,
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
export async function waitingFlags(service: SupabaseClient): Promise<number> {
	return (await flaggedWorlds(service, 0, 0)).total;
}

/** The worlds taken down now, the last taken down first, a page at a time. */
export async function takenDownWorlds(
	service: SupabaseClient,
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
	service: SupabaseClient,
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

const TakenSchema = z.object({ ownerEmail: z.string().nullable(), worldName: z.string() });

/** Takes a world down for a breach of the terms; what the owner's email needs to say so. */
export async function takeDown(
	service: SupabaseClient,
	worldId: string,
	adminId: string,
	reason: string,
): Promise<z.infer<typeof TakenSchema>> {
	const { data, error } = await service.rpc('admin_take_down', {
		p_world: worldId,
		p_admin: adminId,
		p_reason: reason,
		p_kind: 'policy',
	});
	if (error) throw new Error(error.message);
	return TakenSchema.parse(data);
}

/** Lifts a world's takedown, so its owner may share it again; false where it was not taken down. */
export async function liftTakedown(service: SupabaseClient, worldId: string): Promise<boolean> {
	const { data, error } = await service.rpc('admin_lift_takedown', { p_world: worldId });
	if (error) throw new Error(error.message);
	return data === true;
}
