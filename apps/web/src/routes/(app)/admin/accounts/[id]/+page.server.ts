import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { GRANT_MAX_DAYS, GRANTED_TIER } from '#lib/admin/forms.js';
import { PAGE_PARAMS } from '#lib/admin/paging.js';
import { pageIndexOf } from '#lib/paging.js';
import { requireAdmin } from '#lib/server/admin/access.js';
import {
	accountNamed,
	accountWorlds,
	clearProfileText,
	confirmsDeletion,
	deleteAccount,
	endGrant,
	grantTo,
	loadAccount,
	ownedWorld,
	type ProfileText,
	parseEnd,
	parseGrant,
	parseReason,
	parseTransfer,
	parseWorldReason,
	removePhoto,
	restoreWorld,
	setSuspended,
	transferWorld,
	viewToken,
} from '#lib/server/admin/accounts.js';
import { type AdminAction, audited } from '#lib/server/admin/audit.js';
import { requireService } from '#lib/server/admin/service.js';
import { isStaff } from '#lib/server/staff.js';
import { viewLink } from '#lib/worlds/links.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

const HTTP = { seeOther: 303, notFound: 404, conflict: 409, invalid: 422 } as const;
const AccountId = z.uuid();
const NOT_OWNED = 'That world is not this account’s.';

/** The account the address names, or the request ends as not found. */
function accountIdOf(params: { id: string }): string {
	const parsed = AccountId.safeParse(params.id);
	if (!parsed.success) error(HTTP.notFound, 'Not found');
	return parsed.data.toLowerCase();
}

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const id = accountIdOf(params);
	const pageIndex = pageIndexOf(url.searchParams.get(PAGE_PARAMS.page));
	const [account, worlds] = await audited(
		service,
		adminId,
		{ action: 'account.view', targetType: 'account', targetId: id },
		() => Promise.all([loadAccount(service, id), accountWorlds(service, id, pageIndex)]),
	);
	if (!account) error(HTTP.notFound, 'No account has this id.');
	return {
		account,
		staff: isStaff(id),
		worlds,
		pageIndex,
		nowMs: Date.parse(account.now),
		self: id === adminId,
	};
};

/** Suspends an account or ends its suspension, with the reason; an admin's own is left alone. */
async function standing({ locals, params, request }: RequestEvent, suspended: boolean) {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const id = accountIdOf(params);
	if (id === adminId) {
		return fail(HTTP.conflict, { standing: 'You cannot suspend your own account.' });
	}
	const reason = parseReason(await request.formData());
	if (!reason) return fail(HTTP.invalid, { standing: 'Enter a reason.' });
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
	return { done: suspended ? 'Account suspended.' : 'Suspension ended.' };
}

const CLEARED: Record<ProfileText, { action: AdminAction; done: string; none: string }> = {
	bio: { action: 'account.clear_bio', done: 'Bio cleared.', none: 'This account has no bio.' },
	website: {
		action: 'account.clear_website',
		done: 'Website cleared.',
		none: 'This account has no website.',
	},
	display_name: {
		action: 'account.reset_display_name',
		done: 'Display name reset.',
		none: 'This account already has the default display name.',
	},
	username: {
		action: 'account.reset_username',
		done: 'Username reset.',
		none: 'This account has no profile.',
	},
};

/** Clears or resets one part of the profile, audited with its reason before it runs. */
async function clearText({ locals, params, request }: RequestEvent, field: ProfileText) {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const id = accountIdOf(params);
	const reason = parseReason(await request.formData());
	if (!reason) return fail(HTTP.invalid, { [field]: 'Enter a reason.' });
	const { action, done, none } = CLEARED[field];
	const cleared = await audited(
		service,
		adminId,
		{ action, targetType: 'account', targetId: id, reason },
		() => clearProfileText(service, id, field),
	);
	if (!cleared) return fail(HTTP.conflict, { [field]: none });
	return { done };
}

export const actions: Actions = {
	grant: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		const grant = parseGrant(await request.formData());
		if (!grant) {
			return fail(HTTP.invalid, {
				grant: `Choose what to grant and enter a reason. Days must be a whole number from 1 to ${GRANT_MAX_DAYS.toLocaleString('en-US')}.`,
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
				metadata: { tier: GRANTED_TIER, days: grant.days ?? null },
			},
			() => grantTo(service, adminId, id, grant),
		);
		return { done: 'Grant added.' };
	},

	end: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		const end = parseEnd(await request.formData());
		if (!end) return fail(HTTP.invalid, { end: 'Enter a reason for ending the grant.' });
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
		return { done: 'Grant ended.' };
	},

	suspend: (event) => standing(event, true),
	unsuspend: (event) => standing(event, false),

	delete: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		if (id === adminId) {
			return fail(HTTP.conflict, {
				standing: 'Delete your own account from your account settings.',
			});
		}
		const form = await request.formData();
		const reason = parseReason(form);
		const unconfirmed = 'Enter a reason, and type the account’s email exactly to confirm.';
		if (!reason) return fail(HTTP.invalid, { standing: unconfirmed });
		const outcome = await audited(
			service,
			adminId,
			{ action: 'account.delete', targetType: 'account', targetId: id, reason },
			async () => {
				const account = await loadAccount(service, id);
				if (!account) return 'missing';
				if (!confirmsDeletion(form, account.email)) return 'unconfirmed';
				await deleteAccount(service, id);
				return 'deleted';
			},
		);
		if (outcome === 'missing') error(HTTP.notFound, 'No account has this id.');
		if (outcome === 'unconfirmed') return fail(HTTP.invalid, { standing: unconfirmed });
		redirect(HTTP.seeOther, '/admin');
	},

	transfer: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		const asked = parseTransfer(await request.formData());
		if (!asked) {
			return fail(HTTP.invalid, {
				worlds: 'Enter the new owner’s account id or email, and a reason.',
			});
		}
		const outcome = await audited(
			service,
			adminId,
			{
				action: 'world.transfer',
				targetType: 'world',
				targetId: asked.world,
				reason: asked.reason,
				metadata: { from: id, to: asked.to },
			},
			async () => {
				if (!(await ownedWorld(service, id, asked.world))) return 'not owned';
				const to = await accountNamed(service, asked.to);
				if (!to) return 'no account';
				if (to === id) return 'owned already';
				await transferWorld(service, asked.world, to);
				return 'transferred';
			},
		);
		if (outcome === 'not owned') return fail(HTTP.conflict, { worlds: NOT_OWNED });
		if (outcome === 'no account') {
			return fail(HTTP.invalid, { worlds: `No account has the id or email “${asked.to}”.` });
		}
		if (outcome === 'owned already') {
			return fail(HTTP.conflict, { worlds: 'That account owns the world already.' });
		}
		return { done: 'World transferred.' };
	},

	photo: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		const reason = parseReason(await request.formData());
		if (!reason) return fail(HTTP.invalid, { photo: 'Enter a reason.' });
		const removed = await audited(
			service,
			adminId,
			{ action: 'account.remove_photo', targetType: 'account', targetId: id, reason },
			() => removePhoto(service, id),
		);
		if (!removed) return fail(HTTP.conflict, { photo: 'This account has no photo.' });
		return { done: 'Photo removed.' };
	},

	bio: async (event) => clearText(event, 'bio'),

	website: async (event) => clearText(event, 'website'),

	displayName: async (event) => clearText(event, 'display_name'),

	username: async (event) => clearText(event, 'username'),

	restore: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		const asked = parseWorldReason(await request.formData());
		if (!asked) return fail(HTTP.invalid, { worlds: 'Enter a reason for restoring the world.' });
		const restored = await audited(
			service,
			adminId,
			{
				action: 'world.restore',
				targetType: 'world',
				targetId: asked.world,
				reason: asked.reason,
			},
			async () =>
				(await ownedWorld(service, id, asked.world))?.inTrash === true &&
				restoreWorld(service, asked.world),
		);
		if (!restored) {
			return fail(HTTP.conflict, { worlds: 'That world is not in this account’s trash.' });
		}
		return { done: 'World restored.' };
	},

	view: async ({ locals, params, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const id = accountIdOf(params);
		const asked = parseWorldReason(await request.formData());
		if (!asked) return fail(HTTP.invalid, { worlds: 'Enter a reason for opening the world.' });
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
			async () =>
				(await ownedWorld(service, id, asked.world))
					? viewToken(service, asked.world, adminId)
					: undefined,
		);
		if (!token) return fail(HTTP.conflict, { worlds: NOT_OWNED });
		redirect(HTTP.seeOther, viewLink('', asked.world, token));
	},
};
