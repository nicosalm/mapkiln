// The plan an account is on, as its own rows say (PLAN D87, D88): the most generous tier it holds
// now, and until when. Entitlements decide what it may do; this only names it for the account page.
import { z } from 'zod';
import { kept } from '../kept';
import type { Supabase } from '../supabase/types';

/** The tiers sold, each a key of the tiers in Postgres's entitlement config. */
export const PAID_TIERS = ['supporter'] as const;
export type PaidTier = (typeof PAID_TIERS)[number];
export const TIERS = ['free', ...PAID_TIERS] as const;
export type Tier = (typeof TIERS)[number];

export const TIER_LABELS: Record<Tier, string> = {
	free: 'Free',
	supporter: 'Supporter',
};

export interface HeldRow {
	/** None on a row that holds grants of its own instead. */
	tier: PaidTier | null;
	startsAt: string;
	endsAt: string | null;
	/** Whether it runs now, by the database's clock where the database said. */
	running?: boolean;
}

export interface Plan {
	tier: Tier;
	/** When the tier ends, in ms; none for good, or on the free tier. */
	endsAtMs?: number;
}

/**
 * The plan the rows running give: the highest tier, and the latest any row of it ends. A row runs
 * as the database said, where it did; else by `nowMs`, which should be the database's time too.
 */
export function currentPlan(rows: readonly HeldRow[], nowMs: number): Plan {
	const running = rows.filter(
		(row) =>
			row.running ??
			(Date.parse(row.startsAt) <= nowMs &&
				(row.endsAt === null || Date.parse(row.endsAt) > nowMs)),
	);
	const tier =
		[...TIERS].reverse().find((candidate) => running.some((row) => row.tier === candidate)) ??
		'free';
	if (tier === 'free') return { tier };
	const ends = running.filter((row) => row.tier === tier).map((row) => row.endsAt);
	if (ends.includes(null)) return { tier };
	return { tier, endsAtMs: Math.max(...ends.map((end) => Date.parse(end as string))) };
}

interface HoldingRow {
	tier: HeldRow['tier'];
	starts_at: string;
	ends_at: string | null;
	running: boolean;
}

/** The rows the person signed in holds, each running or not by the database's clock. */
export async function heldRows(client: Supabase): Promise<HeldRow[]> {
	const { data, error } = await client.rpc('my_holdings');
	if (error) throw new Error(error.message);
	return ((data as HoldingRow[] | null) ?? []).map((row) => ({
		tier: row.tier,
		startsAt: row.starts_at,
		endsAt: row.ends_at,
		running: row.running,
	}));
}

const lastTier = kept('mapkiln:tier', z.object({ account: z.string(), tier: z.enum(TIERS) }));

/** The tier this browser last read for the account; none where it read none. */
export function keptTier(accountId: string): Tier | undefined {
	const read = lastTier.read();
	return read?.account === accountId ? read.tier : undefined;
}

/** The tier the account holds now, kept for the next page that shows it. */
export async function readTier(client: Supabase, accountId: string): Promise<Tier> {
	const { tier } = currentPlan(await heldRows(client), Date.now());
	lastTier.keep({ account: accountId, tier });
	return tier;
}
