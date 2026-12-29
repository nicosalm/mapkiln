// The numbers the admin area's stats page shows (PLAN D49), read on demand through the service
// role: no rollup, until these queries are slow (DEFERRED).

import { z } from 'zod';
import { SIGNUP_RANGES, type SignupRange } from '../../admin/signup-range';
import { type Signups, SignupsSchema } from '../../admin/signups';
import type { Supabase } from '../../supabase/types';

/** The most accounts one column lists. */
const SIGNUPS_LISTED = 100;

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
	/** Accounts last seen over a month ago, and never seen, beside those seen this week and month. */
	seenEarlier: z.number(),
	neverSeen: z.number(),
	/** Accounts on Supporter now, and those of them who paid for it rather than were granted it. */
	supporters: z.number(),
	supportersPaid: z.number(),
	/** Worlds with more than one member, how many people such a world has (the median), and the roles. */
	worldsShared: z.number(),
	sharedPeopleMedian: z.number(),
	editors: z.number(),
	viewers: z.number(),
	/** Worlds whose versions two or more people kept in the last 30 days: as near to editing together as Postgres knows. */
	coEdited: z.number(),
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

export async function loadStats(service: Supabase, range: SignupRange): Promise<AdminStats> {
	const { data, error } = await service.rpc('admin_stats', { p_days: SIGNUP_RANGES[range] });
	if (error) throw new Error(error.message);
	return StatsSchema.parse(data);
}

/** Who signed up from a day on, over so many days. */
export async function loadSignups(service: Supabase, from: string, days: number): Promise<Signups> {
	const { data, error } = await service.rpc('admin_signups', {
		p_from: from,
		p_days: days,
		p_limit: SIGNUPS_LISTED,
	});
	if (error) throw new Error(error.message);
	return SignupsSchema.parse(data);
}
