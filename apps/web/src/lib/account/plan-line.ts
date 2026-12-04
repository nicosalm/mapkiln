// A plan in a line, as the account page and a redeemed code say it: "Free", "Regular until Jan 2,
// 2027", "Ultimate with no end date", "Founder lifetime".
import type { Redeemed } from './codes';
import { type Plan, TIER_LABELS } from './plan';

const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function planLine(plan: Pick<Plan, 'tier' | 'endsAtMs'> & { founder?: boolean }): string {
	if (plan.founder) return 'Founder lifetime';
	if (plan.tier === 'free') return TIER_LABELS.free;
	const until =
		plan.endsAtMs === undefined ? 'with no end date' : `until ${DATE.format(plan.endsAtMs)}`;
	return `${TIER_LABELS[plan.tier]} ${until}`;
}

export function redeemedLine(redeemed: Redeemed): string {
	return planLine({ tier: redeemed.tier, endsAtMs: redeemed.endsAtMs });
}
