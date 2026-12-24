import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Supabase } from '../supabase/types';
import { memoryStorage } from '../testing/memory-storage';
import { currentPlan, type HeldRow, keptTier, readTier } from './plan';

const NOW = Date.parse('2026-12-03T12:00:00Z');
const row = (
	tier: HeldRow['tier'],
	endsAt: string | null,
	extra: Partial<HeldRow> = {},
): HeldRow => ({
	tier,
	startsAt: '2026-11-01T00:00:00Z',
	endsAt,
	...extra,
});

describe('the plan an account is on', () => {
	it('is free with nothing held, or nothing running', () => {
		expect(currentPlan([], NOW)).toEqual({ tier: 'free' });
		expect(currentPlan([row('supporter', '2026-12-01T00:00:00Z')], NOW)).toEqual({ tier: 'free' });
		expect(
			currentPlan([row('supporter', null, { startsAt: '2027-01-01T00:00:00Z' })], NOW).tier,
		).toBe('free');
	});

	it('is the tier held, until the latest of its rows ends, or for good', () => {
		const rows = [
			row('supporter', '2027-01-01T00:00:00Z'),
			row('supporter', '2027-02-01T00:00:00Z'),
		];
		expect(currentPlan(rows, NOW)).toEqual({
			tier: 'supporter',
			endsAtMs: Date.parse('2027-02-01T00:00:00Z'),
		});
		expect(currentPlan([...rows, row('supporter', null)], NOW).endsAtMs).toBeUndefined();
	});

	it('is not raised by a row of grants of its own, which names no tier', () => {
		expect(currentPlan([row(null, null)], NOW)).toEqual({ tier: 'free' });
	});
});

describe('the tier Pricing marks as one’s own', () => {
	const holding = { tier: 'supporter', starts_at: '2026-11-01T00:00:00Z', ends_at: null };
	const client = (rows: unknown[]) =>
		({ rpc: async () => ({ data: rows, error: null }) }) as unknown as Supabase;

	beforeEach(() => {
		vi.stubGlobal('localStorage', memoryStorage());
	});

	it('is Supporter when granted, with no subscription', async () => {
		expect(await readTier(client([{ ...holding, running: true }]), 'ada')).toBe('supporter');
		expect(await readTier(client([{ ...holding, running: false }]), 'ada')).toBe('free');
	});

	it('is kept for the next visit, and never shown to another account', async () => {
		expect(keptTier('ada')).toBeUndefined();
		await readTier(client([{ ...holding, running: true }]), 'ada');
		expect(keptTier('ada')).toBe('supporter');
		expect(keptTier('bea')).toBeUndefined();
	});
});
