// The gallery's flags in the admin area (PLAN D86, D92): reading the queue, and each action on a world,
// is kept in the audit log before it runs.
import { env } from 'cloudflare:workers';
import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { REPORTS_FORM, WORLD_FORM } from '#lib/admin/forms.js';
import { PAGE_PARAMS } from '#lib/admin/paging.js';
import { pageIndexOf } from '#lib/paging.js';
import { requireAdmin } from '#lib/server/admin/access.js';
import { parseReason, parseWorldReason, viewToken } from '#lib/server/admin/accounts.js';
import { audited } from '#lib/server/admin/audit.js';
import {
	dismissAccountReports,
	dismissFlags,
	flaggedWorlds,
	hasReports,
	liftTakedown,
	reportedAccounts,
	takeDown,
	takenDownWorlds,
} from '#lib/server/admin/flags.js';
import { requireService } from '#lib/server/admin/service.js';
import { takedownEmail } from '#lib/server/email/messages.js';
import { sendAll } from '#lib/server/email/send.js';
import { viewLink, worldNamedBy } from '#lib/worlds/links.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

const HTTP = { seeOther: 303, invalid: 422 } as const;
const NO_REASON = 'Enter a reason.';
const NO_WORLD = 'No world is at that link.';
const TAKEN_ALREADY = 'That world is already taken down.';
const NOT_IN_QUEUE = 'That world has no flags. Open it from its owner’s page.';
const NO_ACCOUNT = 'That is not an account.';

export const load: PageServerLoad = async ({ locals, url }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const flaggedPage = pageIndexOf(url.searchParams.get(PAGE_PARAMS.page));
	const takenDownPage = pageIndexOf(url.searchParams.get(PAGE_PARAMS.takenDown));
	const reportedPage = pageIndexOf(url.searchParams.get(PAGE_PARAMS.reported));
	const [flagged, takenDown, reported] = await audited(
		service,
		adminId,
		{ action: 'flags.view', targetType: 'flags', targetId: '' },
		() =>
			Promise.all([
				flaggedWorlds(service, flaggedPage),
				takenDownWorlds(service, takenDownPage),
				reportedAccounts(service, reportedPage),
			]),
	);
	return { flagged, takenDown, reported, flaggedPage, takenDownPage, reportedPage };
};

/** The admin, the service role, and what the form asks of a world, or nothing where it gives no reason. */
async function asked({ locals, request }: RequestEvent) {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const form = await request.formData();
	return { adminId, service, world: parseWorldReason(form) };
}

/** Takes a world down, from the queue or by its link, and emails its owner why. */
async function takenDown({ locals, request }: RequestEvent) {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const form = await request.formData();
	const link = form.get(WORLD_FORM.link);
	if (typeof link === 'string') {
		const named = worldNamedBy(link);
		if (!named) return fail(HTTP.invalid, { message: NO_WORLD });
		form.set(WORLD_FORM.world, named);
	}
	const world = parseWorldReason(form);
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
	if (taken === 'missing') return fail(HTTP.invalid, { message: NO_WORLD });
	if (taken === 'already') return fail(HTTP.invalid, { message: TAKEN_ALREADY });
	const told = (how: string) => ({ done: `Taken down. ${how}` });
	if (!taken.ownerEmail || !env.EMAIL) return told('The owner has no email address to notify.');
	try {
		await sendAll(env.EMAIL, [
			takedownEmail({
				to: taken.ownerEmail,
				worldName: taken.worldName,
				reason: world.reason,
			}),
		]);
	} catch (error) {
		console.error('the takedown email was not sent', error);
		return told('The email to the owner could not be sent.');
	}
	return told('The owner was emailed the reason.');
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
			async () =>
				(await hasReports(service, world.world))
					? viewToken(service, world.world, adminId)
					: undefined,
		);
		if (token === undefined) return fail(HTTP.invalid, { message: NOT_IN_QUEUE });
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

	dismissAccount: async ({ locals, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const form = await request.formData();
		const account = z.uuid().safeParse(form.get(REPORTS_FORM.account));
		const reason = parseReason(form);
		if (!account.success) return fail(HTTP.invalid, { message: NO_ACCOUNT });
		if (!reason) return fail(HTTP.invalid, { message: NO_REASON });
		await audited(
			service,
			adminId,
			{ action: 'reports.dismiss', targetType: 'account', targetId: account.data, reason },
			() => dismissAccountReports(service, account.data, adminId),
		);
		return { done: 'Reports dismissed.' };
	},

	takeDown: takenDown,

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
