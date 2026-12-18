import type { SupabaseClient } from '@supabase/supabase-js';
import { isHttpError } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import {
	END_FORM,
	FOUNDER_PRODUCT,
	GRANT_FORM,
	GRANT_MAX_DAYS,
	STANDING_FORM,
	WORLD_FORM,
} from '../../admin/forms';
import { adminAccess, requireAdmin } from './access';
import {
	accountNamed,
	endGrant,
	grantRow,
	parseDelete,
	parseEnd,
	parseGrant,
	parseTransfer,
	parseWorldReason,
	setSuspended,
} from './accounts';
import { audited } from './audit';
import { parseAdminIds } from './config';

const ADA = '6b2f8b1b-88b9-4680-8885-6d15582ff4ee';
const BO = '592e24c8-894e-4872-bb9a-28d79a306c75';
const DAY_MS = 86_400_000;
const NOW_MS = Date.UTC(2026, 11, 3);

/** A client whose session has these claims, or none. */
const claiming = (claims: Record<string, unknown> | undefined) =>
	({
		auth: {
			getClaims: async () =>
				claims ? { data: { claims }, error: null } : { data: null, error: new Error('no session') },
		},
	}) as unknown as SupabaseClient;

const form = (fields: Record<string, string>) => {
	const data = new FormData();
	for (const [name, value] of Object.entries(fields)) data.set(name, value);
	return data;
};

const statusOf = (run: () => unknown) => {
	try {
		run();
	} catch (thrown) {
		if (isHttpError(thrown)) return thrown.status;
		throw thrown;
	}
	return undefined;
};

describe('who is an admin', () => {
	it('is every account the config names, by commas or spaces, in any case', () => {
		expect(parseAdminIds(` ${ADA.toUpperCase()},${BO}\n`)).toEqual(new Set([ADA, BO]));
		expect(parseAdminIds(undefined).size).toBe(0);
	});

	it('is no one where the config holds anything but account ids', () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(parseAdminIds(`${ADA}, nico@example.com`).size).toBe(0);
		expect(logged).toHaveBeenCalledOnce();
		logged.mockRestore();
	});

	it('asks of the request’s session that it be an admin’s, signed in with the second factor', async () => {
		const admins = new Set([ADA]);
		expect(await adminAccess(claiming({ sub: ADA, aal: 'aal2' }), admins)).toEqual({
			adminId: ADA,
		});
		expect(await adminAccess(claiming({ sub: ADA, aal: 'aal1' }), admins)).toBe('second factor');
		expect(await adminAccess(claiming({ sub: BO, aal: 'aal2' }), admins)).toBeUndefined();
		expect(await adminAccess(claiming(undefined), admins)).toBeUndefined();
		expect(await adminAccess(undefined, admins)).toBeUndefined();
		expect(await adminAccess(claiming({ sub: ADA, aal: 'aal2' }), new Set())).toBeUndefined();
	});

	it('finds the area missing for anyone else, and asks an admin without two-factor for it', () => {
		expect(statusOf(() => requireAdmin({}))).toBe(404);
		expect(statusOf(() => requireAdmin({ admin: 'second factor' }))).toBe(403);
		expect(requireAdmin({ admin: { adminId: ADA } })).toBe(ADA);
	});
});

describe('the audit log', () => {
	it('takes a request’s row before the request runs, and nothing runs if it cannot', async () => {
		const order: string[] = [];
		let refuse = false;
		const service = {
			from: () => ({
				insert: async (row: Record<string, unknown>) => {
					order.push(`audit ${row.action}`);
					return { error: refuse ? { message: 'down' } : null };
				},
			}),
		} as unknown as SupabaseClient;
		const run = async () => {
			order.push('run');
			return 'done';
		};
		const entry = { action: 'account.view', targetType: 'account', targetId: BO } as const;
		await expect(audited(service, ADA, entry, run)).resolves.toBe('done');
		expect(order).toEqual(['audit account.view', 'run']);
		refuse = true;
		await expect(audited(service, ADA, entry, run)).rejects.toThrow();
		expect(order).toEqual(['audit account.view', 'run', 'audit account.view']);
	});
});

describe('a grant', () => {
	it('is a tier for some days, or for good, with the reason', () => {
		const granted = parseGrant(
			form({
				[GRANT_FORM.what]: 'regular',
				[GRANT_FORM.days]: '30',
				[GRANT_FORM.reason]: ' a tester ',
			}),
		);
		expect(granted).toEqual({ what: 'regular', days: 30, reason: 'a tester' });
		expect(grantRow(ADA, BO, granted ?? fail(), NOW_MS)).toMatchObject({
			user_id: BO,
			source: 'grant',
			tier: 'regular',
			product: null,
			granted_by: ADA,
			ends_at: new Date(NOW_MS + 30 * DAY_MS).toISOString(),
		});
		expect(
			parseGrant(
				form({
					[GRANT_FORM.what]: 'ultimate',
					[GRANT_FORM.days]: '',
					[GRANT_FORM.reason]: 'a school',
				}),
			),
		).toEqual({
			what: 'ultimate',
			days: undefined,
			reason: 'a school',
		});
	});

	it('of the founder lifetime is Ultimate for good, naming its product', () => {
		const founder = parseGrant(
			form({
				[GRANT_FORM.what]: 'founder',
				[GRANT_FORM.days]: '30',
				[GRANT_FORM.reason]: 'a friend',
			}),
		);
		expect(founder?.days).toBeUndefined();
		expect(grantRow(ADA, BO, founder ?? fail(), NOW_MS)).toMatchObject({
			tier: 'ultimate',
			product: FOUNDER_PRODUCT,
			ends_at: null,
		});
	});

	it('is refused without a reason, with days that are no whole number in range, or with nothing chosen', () => {
		const asked = {
			[GRANT_FORM.what]: 'regular',
			[GRANT_FORM.days]: '30',
			[GRANT_FORM.reason]: 'why',
		};
		expect(parseGrant(form({ ...asked, [GRANT_FORM.reason]: '   ' }))).toBeUndefined();
		expect(parseGrant(form({ ...asked, [GRANT_FORM.days]: '1.5' }))).toBeUndefined();
		expect(
			parseGrant(form({ ...asked, [GRANT_FORM.days]: String(GRANT_MAX_DAYS + 1) })),
		).toBeUndefined();
		expect(parseGrant(form({ ...asked, [GRANT_FORM.what]: 'lifetime' }))).toBeUndefined();
		expect(parseEnd(form({ [END_FORM.entitlement]: BO, [END_FORM.reason]: '' }))).toBeUndefined();
	});

	it('is ended by Postgres, for this account alone, saying when there was none running', async () => {
		const asked: unknown[][] = [];
		let ended = true;
		const service = {
			rpc: async (...call: unknown[]) => {
				asked.push(call);
				return { data: ended, error: null };
			},
		} as unknown as SupabaseClient;
		await expect(endGrant(service, ADA, BO)).resolves.toBe(true);
		expect(asked).toEqual([['admin_end_grant', { p_user: ADA, p_entitlement: BO }]]);
		ended = false;
		await expect(endGrant(service, ADA, BO)).resolves.toBe(false);
	});
});

describe('an account’s standing and its worlds', () => {
	it('are changed only with a reason, a deletion only once the account’s email is typed out', () => {
		const deleting = (confirm: string, reason = 'spam') =>
			parseDelete(
				form({ [STANDING_FORM.reason]: reason, [STANDING_FORM.confirm]: confirm }),
				'Bo@example.com',
			);
		expect(deleting(' bo@EXAMPLE.com ')).toBe('spam');
		expect(deleting('bo@example.co')).toBeUndefined();
		expect(deleting('bo@example.com', ' ')).toBeUndefined();
		expect(
			parseDelete(form({ [STANDING_FORM.reason]: 'spam', [STANDING_FORM.confirm]: '' }), null),
		).toBeUndefined();
		expect(
			parseTransfer(
				form({
					[WORLD_FORM.world]: BO,
					[WORLD_FORM.to]: ' ada@example.com ',
					[WORLD_FORM.reason]: 'left the group',
				}),
			),
		).toEqual({
			world: BO,
			to: 'ada@example.com',
			reason: 'left the group',
		});
		expect(
			parseTransfer(
				form({ [WORLD_FORM.world]: 'holt', [WORLD_FORM.to]: ADA, [WORLD_FORM.reason]: 'why' }),
			),
		).toBeUndefined();
		expect(
			parseWorldReason(form({ [WORLD_FORM.world]: BO, [WORLD_FORM.reason]: '' })),
		).toBeUndefined();
	});

	it('is suspended by Supabase’s ban first, and marked only once it holds', async () => {
		const order: string[] = [];
		let banFails = false;
		const service = {
			auth: {
				admin: {
					updateUserById: async (_id: string, change: { ban_duration: string }) => {
						order.push(`ban ${change.ban_duration}`);
						return { error: banFails ? { message: 'refused' } : null };
					},
				},
			},
			rpc: async (name: string, args: { p_suspended: boolean }) => {
				order.push(`${name} ${args.p_suspended}`);
				return { error: null };
			},
		} as unknown as SupabaseClient;
		await setSuspended(service, BO, true);
		await setSuspended(service, BO, false);
		expect(order).toEqual([
			'ban 876000h',
			'admin_mark_suspended true',
			'ban none',
			'admin_mark_suspended false',
		]);
		banFails = true;
		await expect(setSuspended(service, BO, true)).rejects.toThrow('refused');
		expect(order.at(-1)).toBe('ban 876000h');
	});

	it('names another account by its id or its whole email, never by part of one', async () => {
		const found = {
			total: 1,
			items: [
				{
					id: ADA,
					email: 'ada@example.com',
					displayName: null,
					username: 'ada',
					createdAt: '2026-12-01',
					lastSeenAt: null,
					suspendedAt: null,
					founder: false,
				},
			],
		};
		const service = {
			rpc: async () => ({ data: found, error: null }),
		} as unknown as SupabaseClient;
		await expect(accountNamed(service, ADA)).resolves.toBe(ADA);
		await expect(accountNamed(service, 'ADA@example.com')).resolves.toBe(ADA);
		await expect(accountNamed(service, 'ada@')).resolves.toBeUndefined();
	});
});

function fail(): never {
	throw new Error('no grant');
}
