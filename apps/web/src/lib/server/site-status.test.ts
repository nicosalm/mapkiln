import { describe, expect, it, vi } from 'vitest';
import type { SiteStatus } from '../site-status';
import type { Supabase } from '../supabase/types';
import { KeptStatus, readStatus, STATUS_FRESH_MS } from './site-status';

const SLOW: SiteStatus = { notice: 'Saving may be slow today.', signupsPaused: false };

describe('the site’s status', () => {
	it('is read once a minute, however many pages are asked for', async () => {
		const read = vi.fn(async () => SLOW);
		const kept = new KeptStatus(read);
		for (const at of [0, 1, STATUS_FRESH_MS - 1]) expect(await kept.now(at)).toEqual(SLOW);
		expect(read).toHaveBeenCalledTimes(1);
		await kept.now(STATUS_FRESH_MS);
		expect(read).toHaveBeenCalledTimes(2);
	});

	it('holds as it was while it cannot be read, without asking for every page', async () => {
		const read = vi.fn<() => Promise<SiteStatus | undefined>>().mockResolvedValueOnce(SLOW);
		const kept = new KeptStatus(read);
		await kept.now(0);
		expect(await kept.now(STATUS_FRESH_MS)).toEqual(SLOW);
		await kept.now(STATUS_FRESH_MS + 1);
		expect(read).toHaveBeenCalledTimes(2);
	});

	it('is read again at once after a change', async () => {
		const read = vi.fn(async () => SLOW);
		const kept = new KeptStatus(read);
		await kept.now(0);
		await kept.renew();
		expect(read).toHaveBeenCalledTimes(2);
		expect(kept.status).toEqual(SLOW);
	});

	it('is not known where Postgres cannot be asked or answers something else', async () => {
		const answering = (answer: () => Promise<{ data: unknown }>) =>
			({ rpc: () => ({ abortSignal: answer }) }) as unknown as Supabase;
		expect(await readStatus(undefined)).toBeUndefined();
		expect(await readStatus(answering(async () => ({ data: 'x' })))).toBeUndefined();
		const unreachable = async () => {
			throw new Error('unreachable');
		};
		expect(await readStatus(answering(unreachable))).toBeUndefined();
		const nothing = { notice: null, signupsPaused: true };
		expect(await readStatus(answering(async () => ({ data: nothing })))).toEqual({
			notice: undefined,
			signupsPaused: true,
		});
	});
});
