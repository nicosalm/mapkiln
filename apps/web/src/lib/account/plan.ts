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
}

export interface Plan {
	tier: Tier;
	/** When the tier ends, in ms; none for good, or on the free tier. */
	endsAtMs?: number;
	founder: boolean;
}

/** The plan the rows running at `nowMs` give: the highest tier, and the latest any row of it ends. */
export function currentPlan(rows: readonly HeldRow[], nowMs: number): Plan {
	const running = rows.filter(
		(row) =>
			Date.parse(row.startsAt) <= nowMs && (row.endsAt === null || Date.parse(row.endsAt) > nowMs),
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

/** The rows the person signed in holds, read under their own session. */
export async function heldRows(client: SupabaseClient): Promise<HeldRow[]> {
	const { data, error } = await client
		.from('entitlements')
		.select('tier, product, starts_at, ends_at');
	if (error) throw new Error(error.message);
	return (data ?? []).map((row) => ({
		tier: row.tier,
		product: row.product,
		startsAt: row.starts_at,
		endsAt: row.ends_at,
	}));
}
