// Telling someone once that Supporter has ended (PLAN D162): the first time they open Your worlds in a
// browser after it has, however it ended (cancelled, not renewed, refunded, or a code run out).
import { z } from 'zod';
import { currentPlan, type HeldRow } from '../account/plan';
import { kept } from '../kept';

const MS_PER_DAY = 86_400_000;
/** An end longer ago than this is told to no one: it would come up in every new browser for good. */
export const TELL_WITHIN_DAYS = 90;

const lastTold = kept(
	'mapkiln:supporter-ended',
	z.object({ account: z.string(), endedMs: z.number() }),
);

/** When Supporter last ended for an account that holds it no longer; none where it runs, or never did. */
function endedMs(rows: readonly HeldRow[], nowMs: number): number | undefined {
	if (currentPlan(rows, nowMs).tier === 'supporter') return undefined;
	const ends = rows.flatMap((row) =>
		row.tier === 'supporter' && row.endsAt !== null ? [Date.parse(row.endsAt)] : [],
	);
	return ends.length > 0 ? Math.max(...ends) : undefined;
}

/** Whether to tell the account that its Supporter has ended, which counts as telling it. */
export function tellsOfEnd(accountId: string, rows: readonly HeldRow[], nowMs: number): boolean {
	const ended = endedMs(rows, nowMs);
	if (ended === undefined || nowMs - ended > TELL_WITHIN_DAYS * MS_PER_DAY) return false;
	const told = lastTold.read();
	if (told?.account === accountId && told.endedMs === ended) return false;
	lastTold.keep({ account: accountId, endedMs: ended });
	return true;
}
