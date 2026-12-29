// The site's status for the head of each page (`site-status.ts`), read from Postgres at most once
// a minute by each copy of the server, and given up on quickly, so it never holds up a page.
import { z } from 'zod';
import { type SiteStatus, USUAL_STATUS } from '../site-status';
import type { Supabase } from '../supabase/types';

/** How long a status is taken to hold: a change reaches every page within it. */
export const STATUS_FRESH_MS = 60_000;
const TIMEOUT_MS = 500;

const StatusSchema = z
	.object({ notice: z.string().nullable(), signupsPaused: z.boolean() })
	.transform(({ notice, signupsPaused }) => ({ notice: notice ?? undefined, signupsPaused }));

/** The status as Postgres has it now; none where it cannot say in time. */
export async function readStatus(client: Supabase | undefined): Promise<SiteStatus | undefined> {
	if (!client) return undefined;
	try {
		const { data } = await client.rpc('site_status').abortSignal(AbortSignal.timeout(TIMEOUT_MS));
		return StatusSchema.safeParse(data).data;
	} catch {
		return undefined;
	}
}

export class KeptStatus {
	/** The last status read. */
	status: SiteStatus = USUAL_STATUS;
	private readAtMs = Number.NEGATIVE_INFINITY;

	constructor(private readonly read: () => Promise<SiteStatus | undefined>) {}

	/** The last status read, read again once it is a minute old; where that fails, the last one holds for another. */
	async now(nowMs = Date.now()): Promise<SiteStatus> {
		if (nowMs - this.readAtMs >= STATUS_FRESH_MS) {
			this.readAtMs = nowMs;
			this.status = (await this.read()) ?? this.status;
		}
		return this.status;
	}

	/** Reads it again at once, as when an admin has changed it. */
	async renew(): Promise<void> {
		this.readAtMs = Number.NEGATIVE_INFINITY;
		await this.now();
	}
}
