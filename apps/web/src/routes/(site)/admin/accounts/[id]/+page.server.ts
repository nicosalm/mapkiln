import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { requireAdmin } from '#lib/server/admin/access.js';
import {
	accountNamed,
	deleteAccount,
	endGrant,
	grantTo,
	loadAccount,
	parseDelete,
	parseEnd,
	parseGrant,
	parseReason,
	parseTransfer,
	parseWorldReason,
	restoreWorld,
	setSuspended,
	transferWorld,
	viewToken,
} from '#lib/server/admin/accounts.js';
import { audited } from '#lib/server/admin/audit.js';
import { requireService } from '#lib/server/admin/service.js';
import { viewLink } from '#lib/worlds/links.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

const HTTP = { seeOther: 303, notFound: 404, conflict: 409, invalid: 422 } as const;
const AccountId = z.uuid();

/** The account the address names, or the request ends as not found. */
function accountIdOf(params: { id: string }): string {
	const parsed = AccountId.safeParse(params.id);
	if (!parsed.success) error(HTTP.notFound, 'Not found');
	return parsed.data.toLowerCase();
}

export const load: PageServerLoad = async ({ locals, params }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const id = accountIdOf(params);
	const account = await audited(
		service,
		adminId,
		{ action: 'account.view', targetType: 'account', targetId: id },
		() => loadAccount(service, id),
	);
	if (!account) error(HTTP.notFound, 'No account has this id.');
	return { account, nowMs: Date.parse(account.now), self: id === adminId };
};

/** Suspends an account or ends its suspension, with the reason; an admin's own is left alone. */
async function standing({ locals, params, request }: RequestEvent, suspended: boolean) {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const id = accountIdOf(params);
	if (id === adminId) {
		return fail(HTTP.conflict, { standing: 'An admin does not suspend their own account.' });
	}
	const reason = parseReason(await request.formData());
	if (!reason) return fail(HTTP.invalid, { standing: 'Give the reason.' });
	await audited(
		service,
		adminId,
		{
			action: suspended ? 'account.suspend' : 'account.unsuspend',
			targetType: 'account',
			targetId: id,
			reason,
		},
		() => setSuspended(service, id, suspended),
	);
	return { suspended };
}

export const actions: Actions = {
	grant: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		const grant = parseGrant(await request.formData());
		if (!grant) {
			return fail(HTTP.invalid, {
				grant:
					'Choose what to grant and give the reason. Days are a whole number, ten years at most.',
			});
		}
		await audited(
			service,
			adminId,
			{
				action: 'entitlement.grant',
				targetType: 'account',
				targetId: id,
				reason: grant.reason,
				metadata: { what: grant.what, days: grant.days ?? null },
			},
			() => grantTo(service, adminId, id, grant),
		);
		return { granted: true };
	},

	end: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		const end = parseEnd(await request.formData());
		if (!end) return fail(HTTP.invalid, { end: 'Give the reason the grant ends.' });
		const ended = await audited(
			service,
			adminId,
			{
				action: 'entitlement.end',
				targetType: 'account',
				targetId: id,
				reason: end.reason,
				metadata: { entitlement: end.entitlement },
			},
			() => endGrant(service, id, end.entitlement),
		);
		if (!ended) return fail(HTTP.conflict, { end: 'That grant has ended already.' });
		return { ended: true };
	},

	suspend: (event) => standing(event, true),
	unsuspend: (event) => standing(event, false),

	delete: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		if (id === adminId) {
			return fail(HTTP.conflict, { standing: 'Delete your own account from your account page.' });
		}
		const account = await loadAccount(service, id);
		if (!account) error(HTTP.notFound, 'No account has this id.');
		const reason = parseDelete(await request.formData(), account.email);
		if (!reason) {
			return fail(HTTP.invalid, {
				standing: 'Give the reason, and type the account’s email to confirm.',
			});
		}
		await audited(
			service,
			adminId,
			{ action: 'account.delete', targetType: 'account', targetId: id, reason },
			() => deleteAccount(service, id),
		);
		redirect(HTTP.seeOther, '/admin');
	},

	transfer: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		const asked = parseTransfer(await request.formData());
		if (!asked) {
			return fail(HTTP.invalid, {
				worlds: 'Name the account by its id or its email, and give the reason.',
			});
		}
		const account = await loadAccount(service, id);
		if (!account?.worlds.some((world) => world.id === asked.world)) {
			return fail(HTTP.conflict, { worlds: 'That world is not this account’s.' });
		}
		const to = await accountNamed(service, asked.to);
		if (!to) return fail(HTTP.invalid, { worlds: `No account has the id or email “${asked.to}”.` });
		if (to === id) return fail(HTTP.conflict, { worlds: 'That account owns the world already.' });
		await audited(
			service,
			adminId,
			{
				action: 'world.transfer',
				targetType: 'world',
				targetId: asked.world,
				reason: asked.reason,
				metadata: { from: id, to },
			},
			() => transferWorld(service, asked.world, to),
		);
		return { transferred: true };
	},

	restore: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		const asked = parseWorldReason(await request.formData());
		if (!asked) return fail(HTTP.invalid, { worlds: 'Give the reason the world comes back.' });
		const account = await loadAccount(service, id);
		if (!account?.worlds.some((world) => world.id === asked.world && world.deletedAt !== null)) {
			return fail(HTTP.conflict, { worlds: 'That world is not in this account’s trash.' });
		}
		await audited(
			service,
			adminId,
			{
				action: 'world.restore',
				targetType: 'world',
				targetId: asked.world,
				reason: asked.reason,
			},
			() => restoreWorld(service, asked.world),
		);
		return { restored: true };
	},

	view: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		const asked = parseWorldReason(await request.formData());
		if (!asked) return fail(HTTP.invalid, { worlds: 'Give the reason the world is opened.' });
		const account = await loadAccount(service, id);
		if (!account?.worlds.some((world) => world.id === asked.world)) {
			return fail(HTTP.conflict, { worlds: 'That world is not this account’s.' });
		}
		const token = await audited(
			service,
			adminId,
			{
				action: 'world.view_content',
				targetType: 'world',
				targetId: asked.world,
				reason: asked.reason,
				metadata: { account: id },
			},
			() => viewToken(service, asked.world, adminId),
		);
		redirect(HTTP.seeOther, viewLink('', asked.world, token));
	},
};
