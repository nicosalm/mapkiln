// The gallery's flags as the admin area reviews them (PLAN D86, D92), through the service role:
// the worlds flagged and not yet reviewed, those taken down, and what an admin does about them.
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { FLAG_KINDS } from '../../gallery/flags';

const FlaggedSchema = z.array(
	z.object({
		id: z.uuid(),
		name: z.string(),
		visibility: z.enum(['private', 'link', 'listed']),
		ownerId: z.uuid(),
		ownerName: z.string().nullable(),
		flags: z.array(
			z.object({
				id: z.uuid(),
				kind: z.enum(FLAG_KINDS),
				note: z.string().nullable(),
				createdAt: z.string(),
			}),
		),
	}),
);

const TakenDownSchema = z.array(
	z.object({
		id: z.uuid(),
		name: z.string(),
		ownerId: z.uuid(),
		ownerName: z.string().nullable(),
		reason: z.string(),
		takenAt: z.string().nullable(),
	}),
);

export type FlaggedWorld = z.infer<typeof FlaggedSchema>[number];
export type TakenDownWorld = z.infer<typeof TakenDownSchema>[number];

/** The flags still waiting, by world, the newest first; and the worlds taken down now. */
export async function loadFlags(
	service: SupabaseClient,
): Promise<{ flagged: FlaggedWorld[]; takenDown: TakenDownWorld[] }> {
	const [flagged, takenDown] = await Promise.all([
		service.rpc('admin_reports'),
		service.rpc('admin_takedowns'),
	]);
	if (flagged.error) throw new Error(flagged.error.message);
	if (takenDown.error) throw new Error(takenDown.error.message);
	return {
		flagged: FlaggedSchema.parse(flagged.data),
		takenDown: TakenDownSchema.parse(takenDown.data),
	};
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
