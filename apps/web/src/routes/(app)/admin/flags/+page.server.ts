// The gallery's flags in the admin area (PLAN D86, D92): reading the queue, and each action on a
// world from it, is kept in the audit log before it runs.
import { env } from 'cloudflare:workers';
import { fail, redirect } from '@sveltejs/kit';
import { PAGE_PARAMS } from '#lib/admin/paging.js';
import { pageIndexOf } from '#lib/paging.js';
import { requireAdmin } from '#lib/server/admin/access.js';
import { parseWorldReason, viewToken } from '#lib/server/admin/accounts.js';
import { audited } from '#lib/server/admin/audit.js';
import {
	dismissFlags,
	flaggedWorlds,
	liftTakedown,
	takeDown,
	takenDownWorlds,
} from '#lib/server/admin/flags.js';
import { requireService } from '#lib/server/admin/service.js';
import { takedownEmail } from '#lib/server/email/messages.js';
import { sendAll } from '#lib/server/email/send.js';
import { viewLink } from '#lib/worlds/links.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

const HTTP = { seeOther: 303, invalid: 422 } as const;
const NO_REASON = 'Enter a reason.';

export const load: PageServerLoad = async ({ locals, url }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const flaggedPage = pageIndexOf(url.searchParams.get(PAGE_PARAMS.page));
	const takenDownPage = pageIndexOf(url.searchParams.get(PAGE_PARAMS.takenDown));
	const [flagged, takenDown] = await audited(
		service,
		adminId,
		{ action: 'flags.view', targetType: 'flags', targetId: '' },
		() =>
			Promise.all([flaggedWorlds(service, flaggedPage), takenDownWorlds(service, takenDownPage)]),
	);
	return { flagged, takenDown, flaggedPage, takenDownPage };
};

/** The admin, the service role and what the form asks of a world, or why it cannot be done. */
async function asked({ locals, request }: RequestEvent) {
	const adminId = requireAdmin(locals);
	const service = requireService();
	return { adminId, service, world: parseWorldReason(await request.formData()) };
}

export const actions: Actions = {
	view: async (event) => {
		const { adminId, service, world } = await asked(event);
		if (!world) return fail(HTTP.invalid, { message: NO_REASON });
		const token = await audited(
			service,
			adminId,
			{
				action: 'world.view_content',
				targetType: 'world',
				targetId: world.world,
				reason: world.reason,
				metadata: { from: 'flags' },
			},
			() => viewToken(service, world.world, adminId),
		);
		redirect(HTTP.seeOther, viewLink('', world.world, token));
	},

	dismiss: async (event) => {
		const { adminId, service, world } = await asked(event);
		if (!world) return fail(HTTP.invalid, { message: NO_REASON });
		await audited(
			service,
			adminId,
			{ action: 'flags.dismiss', targetType: 'world', targetId: world.world, reason: world.reason },
			() => dismissFlags(service, world.world, adminId),
		);
		return { done: 'Flags dismissed.' };
	},

	takeDown: async (event) => {
		const { adminId, service, world } = await asked(event);
		if (!world) return fail(HTTP.invalid, { message: NO_REASON });
		const taken = await audited(
			service,
			adminId,
			{
				action: 'world.take_down',
				targetType: 'world',
				targetId: world.world,
				reason: world.reason,
			},
			() => takeDown(service, world.world, adminId, world.reason),
		);
		if (!taken.ownerEmail || !env.EMAIL)
			return { done: 'Taken down. The owner has no email address to notify.' };
		try {
			await sendAll(env.EMAIL, [
				takedownEmail({ to: taken.ownerEmail, worldName: taken.worldName, reason: world.reason }),
			]);
		} catch (error) {
			console.error('the takedown email was not sent', error);
			return { done: 'Taken down, but the email to the owner could not be sent.' };
		}
		return { done: 'Taken down. The owner was emailed the reason.' };
	},

	lift: async (event) => {
		const { adminId, service, world } = await asked(event);
		if (!world) return fail(HTTP.invalid, { message: NO_REASON });
		await audited(
			service,
			adminId,
			{
				action: 'world.lift_takedown',
				targetType: 'world',
				targetId: world.world,
				reason: world.reason,
			},
			() => liftTakedown(service, world.world),
		);
		return { done: 'Takedown lifted.' };
	},
};
