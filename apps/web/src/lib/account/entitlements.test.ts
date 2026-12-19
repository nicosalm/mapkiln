import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { CloudError, limitReached } from '../worlds/cloud';
import {
	can,
	type Entitlements,
	type Feature,
	hasRoom,
	holdsEveryFeature,
	myEntitlements,
	parseEntitlements,
	quota,
} from './entitlements';

const MIGRATIONS = join(import.meta.dirname, '../../../../../supabase/migrations');
const FEATURES: readonly Feature[] = ['exportSvg', 'commercialUse'];

const FREE: Entitlements = {
	maxWorlds: 3,
	maxEditors: 2,
	historyDays: 7,
	exportPngPx: 4096,
	features: [],
};
const UNLIMITED: Entitlements = {
	maxWorlds: 1000,
	maxEditors: null,
	historyDays: null,
	exportPngPx: 8192,
	features: ['commercialUse', 'exportSvg'],
};

/** A client whose `my_entitlements` answers as given. */
const answering = (data: unknown, error: unknown = null) =>
	({ rpc: async () => ({ data, error }) }) as unknown as SupabaseClient;

/** The config the newest migration that sets it writes: the free tier and each tier. */
function seededConfig(): { free: unknown; tiers: Record<string, unknown> } {
	const sql = readdirSync(MIGRATIONS)
		.filter((file) => file.endsWith('.sql'))
		.sort()
		.map((file) => readFileSync(join(MIGRATIONS, file), 'utf8'))
		.join('\n');
	const seeded = [...sql.matchAll(/\$config\$([\s\S]*?)\$config\$/g)].at(-1)?.[1];
	if (!seeded) throw new Error('no migration seeds the entitlement config');
	return JSON.parse(seeded);
}

describe('entitlements', () => {
	it('say what a quota leaves room for, null for no limit', () => {
		expect(hasRoom(FREE, 'maxWorlds', 2)).toBe(true);
		expect(hasRoom(FREE, 'maxWorlds', 3)).toBe(false);
		expect(hasRoom(UNLIMITED, 'maxEditors', Number.MAX_SAFE_INTEGER)).toBe(true);
		expect(quota(FREE, 'historyDays')).toBe(7);
		expect(quota(UNLIMITED, 'historyDays')).toBeNull();
		expect(can(FREE, 'exportSvg')).toBe(false);
		expect(can(UNLIMITED, 'exportSvg')).toBe(true);
	});

	it('are read as Postgres gives them, and promise nothing where it gives anything else', async () => {
		await expect(myEntitlements(answering(UNLIMITED))).resolves.toEqual(UNLIMITED);
		await expect(myEntitlements(answering(null))).resolves.toBeUndefined();
		await expect(
			myEntitlements(answering({ ...FREE, maxWorlds: 'three' })),
		).resolves.toBeUndefined();
		await expect(
			myEntitlements(answering(null, { message: 'unreachable', code: 'PGRST000' })),
		).rejects.toBeInstanceOf(CloudError);
	});

	it('read every tier the config in Postgres holds, with only the features this app knows', () => {
		const config = seededConfig();
		for (const tier of [config.free, ...Object.values(config.tiers)]) {
			const held = parseEntitlements(tier);
			expect(held).toBeDefined();
			for (const feature of held?.features ?? []) expect(FEATURES).toContain(feature);
		}
	});
});

describe('a refusal at a plan’s limit', () => {
	it('names the limit, told apart from other refusals', () => {
		expect(limitReached(new CloudError('full', '54000', 'maxWorlds'))).toBe('maxWorlds');
		expect(limitReached(new CloudError('full', '54000', 'maxEditors'))).toBe('maxEditors');
		// Too many invites waiting is a limit of its own, no plan's.
		expect(limitReached(new CloudError('waiting', '54000'))).toBeUndefined();
		expect(limitReached(new CloudError('refused', '42501', 'maxWorlds'))).toBeUndefined();
		expect(limitReached(new Error('elsewhere'))).toBeUndefined();
	});
});

describe('holdsEveryFeature', () => {
	const held = (features: string[]) => ({
		maxWorlds: 3,
		maxEditors: 2,
		historyDays: 7,
		exportPngPx: 4096,
		features,
	});

	// Regression: a Supporter's worlds page still offered See pricing, with nothing more to buy.
	it('holds where an account has every feature a tier adds, and not where one is missing', () => {
		expect(holdsEveryFeature(held([...FEATURES]))).toBe(true);
		expect(holdsEveryFeature(held(['exportSvg']))).toBe(false);
		expect(holdsEveryFeature(held([]))).toBe(false);
	});
});
