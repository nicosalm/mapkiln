// The gallery's flags and the copyright notices in the admin area (PLAN D86, D92): reading the
// queue, and each action on a world from it, is kept in the audit log before it runs.
import { env } from 'cloudflare:workers';
import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { COUNTER_NOTICE_WAIT, STRIKES_TO_CLOSE } from '#lib/account/limits.js';
import { REPORTS_FORM, WORLD_FORM } from '#lib/admin/forms.js';
import { PAGE_PARAMS } from '#lib/admin/paging.js';
import { addBusinessDays } from '#lib/copyright/business-days.js';
import { COUNTER_NOTICE_HREF } from '#lib/copyright/notices.js';
import { pageIndexOf } from '#lib/paging.js';
import { requireAdmin } from '#lib/server/admin/access.js';
import {
	parseReason,
	parseWorldReason,
	setSuspended,
	viewToken,
} from '#lib/server/admin/accounts.js';
import { audited } from '#lib/server/admin/audit.js';
import {
	counterNotice,
	dismissAccountReports,
	dismissFlags,
	flaggedWorlds,
	hasReports,
	liftTakedown,
	markCounterSent,
	reportedAccounts,
	type TakedownKind,
	takeDown,
	takenDownWorlds,
} from '#lib/server/admin/flags.js';
import { requireService } from '#lib/server/admin/service.js';
import { counterNoticeEmail, takedownEmail } from '#lib/server/email/messages.js';
import { sendAll } from '#lib/server/email/send.js';
import { viewLink } from '#lib/worlds/links.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

const HTTP = { seeOther: 303, invalid: 422 } as const;
const NO_REASON = 'Enter a reason.';
const NO_NOTICE = 'A takedown for copyright is made from the notice it acts on.';
const NO_COUNTER = 'No counter-notice is waiting to be sent on.';
const NOT_IN_QUEUE = 'That world has no flags or notices. Open it from its owner’s page.';
const NO_ACCOUNT = 'That is not an account.';
/** Where the copyright policy names the agent, for an owner whose account is closed and cannot sign in to answer. */
const AGENT_HREF = '/copyright#agent';
/** Why an account is suspended once its strikes close it, as the audit log keeps it. */
const CLOSED_FOR_STRIKES = `${STRIKES_TO_CLOSE} standing copyright strikes`;
const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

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

/** The admin, the service role, the form, and what it asks of a world, or why it cannot be done. */
async function asked({ locals, request }: RequestEvent) {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const form = await request.formData();
	return { adminId, service, form, world: parseWorldReason(form) };
}

/**
 * Takes the world down and emails its owner why. For copyright it is a strike against the owner,
 * and the strike that closes the account suspends it, in the audit log as a suspension of its own.
 */
async function takenDown(event: RequestEvent, kind: TakedownKind) {
	const { adminId, service, form, world } = await asked(event);
	if (!world) return fail(HTTP.invalid, { message: NO_REASON });
	const notice = z.uuid().safeParse(form.get(WORLD_FORM.notice));
	if (kind === 'copyright' && !notice.success) return fail(HTTP.invalid, { message: NO_NOTICE });
	const takedown =
		kind === 'copyright' && notice.success
			? { kind, notice: notice.data }
			: ({ kind: 'policy' } as const);
	const taken = await audited(
		service,
		adminId,
		{
			action: 'world.take_down',
			targetType: 'world',
			targetId: world.world,
			reason: world.reason,
			metadata: takedown,
		},
		() => takeDown(service, world.world, adminId, world.reason, takedown),
	);
	if (taken.closes) {
		await audited(
			service,
			adminId,
			{
				action: 'account.suspend',
				targetType: 'account',
				targetId: taken.ownerId,
				reason: CLOSED_FOR_STRIKES,
				metadata: { world: world.world },
			},
			() => setSuspended(service, taken.ownerId, true),
		);
	}
	const did = [
		kind === 'copyright'
			? `Taken down for copyright: strike ${taken.strikes} of ${STRIKES_TO_CLOSE} against its owner.`
			: 'Taken down.',
		...(taken.closes ? ['The owner’s account is closed.'] : []),
	];
	const told = (how: string) => ({ done: [...did, how].join(' ') });
	if (!taken.ownerEmail || !env.EMAIL) return told('The owner has no email address to notify.');
	try {
		await sendAll(env.EMAIL, [
			takedownEmail({
				to: taken.ownerEmail,
				worldName: taken.worldName,
				reason: world.reason,
				copyright:
					kind === 'copyright'
						? {
								strikes: taken.strikes,
								strikesToClose: STRIKES_TO_CLOSE,
								closes: taken.closes,
								policyUrl: `${event.url.origin}${taken.closes ? AGENT_HREF : COUNTER_NOTICE_HREF}`,
							}
						: undefined,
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

	takeDown: (event) => takenDown(event, 'policy'),
	takeDownForCopyright: (event) => takenDown(event, 'copyright'),

	sendCounter: async (event) => {
		const { adminId, service, world } = await asked(event);
		if (!world) return fail(HTTP.invalid, { message: NO_REASON });
		const mail = env.EMAIL;
		if (!mail) return fail(HTTP.invalid, { message: 'This copy of MapKiln sends no email.' });
		const sentTo = await audited(
			service,
			adminId,
			{
				action: 'world.send_counter_notice',
				targetType: 'world',
				targetId: world.world,
				reason: world.reason,
			},
			async () => {
				const answer = await counterNotice(service, world.world);
				if (!answer) return undefined;
				if (answer.claimants.length === 0) return 0;
				const counteredAtMs = Date.parse(answer.counteredAt);
				const liftedOn = (businessDays: number) =>
					DAY.format(addBusinessDays(counteredAtMs, businessDays));
				await sendAll(
					mail,
					answer.claimants.map((to) =>
						counterNoticeEmail({
							to,
							worldName: answer.worldName,
							counter: answer.counter,
							liftedFrom: liftedOn(COUNTER_NOTICE_WAIT.leastBusinessDays),
							liftedBy: liftedOn(COUNTER_NOTICE_WAIT.mostBusinessDays),
							policyUrl: `${event.url.origin}${AGENT_HREF}`,
						}),
					),
				);
				await markCounterSent(service, world.world);
				return answer.claimants.length;
			},
		);
		if (sentTo === undefined) return fail(HTTP.invalid, { message: NO_COUNTER });
		return {
			done:
				sentTo === 0
					? 'No notice named an address to send the counter-notice to.'
					: 'Counter-notice forwarded.',
		};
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
