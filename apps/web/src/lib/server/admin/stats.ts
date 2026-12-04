// The numbers the admin area's stats page shows (PLAN D49), read on demand through the service
// role: no rollup, until these queries are slow (DEFERRED).
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

/** The days of sign-ups the page draws. */
export const STATS_DAYS = 30;

const StatsSchema = z.object({
	accounts: z.number(),
	newThisWeek: z.number(),
	seenThisWeek: z.number(),
	seenThisMonth: z.number(),
	worlds: z.number(),
	worldsInTrash: z.number(),
	sharedByLink: z.number(),
	listed: z.number(),
	worldBytes: z.number(),
	versionBytes: z.number(),
	firstWeekCohort: z.number(),
	firstWeekReturned: z.number(),
	signups: z.array(z.object({ day: z.string(), accounts: z.number() })),
	/** The founder lifetimes the offer sells (PLAN D87), those sold and not refunded, and those staff granted. */
	founderPlaces: z.number(),
	foundersSold: z.number(),
	foundersGranted: z.number(),
	/** The largest worlds, the trash's included as it is still stored. */
	largestWorlds: z.array(
		z.object({
			id: z.uuid(),
			name: z.string(),
			ownerId: z.uuid(),
			ownerName: z.string().nullable(),
			ownerEmail: z.string().nullable(),
			docBytes: z.number(),
			deletedAt: z.string().nullable(),
		}),
	),
	mostKarma: z.array(
		z.object({
			id: z.uuid(),
			name: z.string().nullable(),
			email: z.string().nullable(),
			karma: z.number(),
		}),
	),
});

export type AdminStats = z.infer<typeof StatsSchema>;

export async function loadStats(service: SupabaseClient): Promise<AdminStats> {
	const { data, error } = await service.rpc('admin_stats', { p_days: STATS_DAYS });
	if (error) throw new Error(error.message);
	return StatsSchema.parse(data);
}
