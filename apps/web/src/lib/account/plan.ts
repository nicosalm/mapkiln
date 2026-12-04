// The plan an account is on, as its own rows say (PLAN D87, D88): the most generous tier it holds
// now, until when, and whether it holds the founder lifetime. Entitlements decide what it may do;
// this only names it for the account page.
import type { SupabaseClient } from '@supabase/supabase-js';
import { FOUNDER_PRODUCT } from './marks';

export const TIERS = ['free', 'regular', 'ultimate'] as const;
export type Tier = (typeof TIERS)[number];

export const TIER_LABELS: Record<Tier, string> = {
	free: 'Free',
	regular: 'Regular',
	ultimate: 'Ultimate',
};

export interface HeldRow {
	tier: 'regular' | 'ultimate' | null;
	product: string | null;
	startsAt: string;
	endsAt: string | null;
	/** Whether it runs now, by the database's clock where the database said. */
	running?: boolean;
}

export interface Plan {
	tier: Tier;
	/** When the tier ends, in ms; none for good, or on the free tier. */
	endsAtMs?: number;
	founder: boolean;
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
	const founder = running.some((row) => row.product === FOUNDER_PRODUCT);
	const tier =
		[...TIERS].reverse().find((candidate) => running.some((row) => row.tier === candidate)) ??
		'free';
	if (tier === 'free') return { tier, founder };
	const ends = running.filter((row) => row.tier === tier).map((row) => row.endsAt);
	if (ends.includes(null)) return { tier, founder };
	return { tier, founder, endsAtMs: Math.max(...ends.map((end) => Date.parse(end as string))) };
}

interface HoldingRow {
	tier: HeldRow['tier'];
	product: string | null;
	starts_at: string;
	ends_at: string | null;
	running: boolean;
}

/** The rows the person signed in holds, each running or not by the database's clock. */
export async function heldRows(client: SupabaseClient): Promise<HeldRow[]> {
	const { data, error } = await client.rpc('my_holdings');
	if (error) throw new Error(error.message);
	return ((data as HoldingRow[] | null) ?? []).map((row) => ({
		tier: row.tier,
		product: row.product,
		startsAt: row.starts_at,
		endsAt: row.ends_at,
		running: row.running,
	}));
}
