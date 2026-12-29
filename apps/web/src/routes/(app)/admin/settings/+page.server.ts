// The site's settings in the admin area: new accounts paused, the notice over every page, where
// staff are told of reports, and where /discord leads. Each change is kept in the audit log
// before it runs.
import { env } from 'cloudflare:workers';
import { fail } from '@sveltejs/kit';
import { inviteIn } from '#lib/admin/discord-invite.js';
import { DISCORD_FORM, NOTICE_FORM, REPORT_EMAIL_FORM, SIGNUPS_FORM } from '#lib/admin/forms.js';
import { requireAdmin } from '#lib/server/admin/access.js';
import { type AdminAction, audited } from '#lib/server/admin/audit.js';
import { requireService } from '#lib/server/admin/service.js';
import { discordInvite } from '#lib/server/discord-invite.js';
import { emailIn, reportEmail, setReportEmail } from '#lib/server/report-email.js';
import { readStatus } from '#lib/server/site-status.js';
import { siteStatus } from '#lib/server/site-status-kept.js';
import { NOTICE_MAX_LENGTH } from '#lib/site-status.js';
import type { Json } from '#lib/supabase/database.types.js';
import type { Supabase } from '#lib/supabase/types.js';
import { MODERATION_EMAIL } from '$app/env/private';
import type { Actions, PageServerLoad } from './$types';

const HTTP = { invalid: 422 } as const;
const TARGET = { targetType: 'settings' } as const;

export const load: PageServerLoad = async ({ locals }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	return audited(
		service,
		adminId,
		{ action: 'settings.view', ...TARGET, targetId: '' },
		async () => {
			const [status, discord, reports] = await Promise.all([
				readStatus(service),
				discordInvite(),
				reportEmail(env.BLOBS, MODERATION_EMAIL),
			]);
			if (!status) throw new Error('The settings could not be read');
			return { ...status, discord, reports };
		},
	);
};

/** The section a form belongs to, which its answer is shown in. */
export type Section = 'signups' | 'notice' | 'reports' | 'discord';
const refused = (section: Section, message: string, given: string) =>
	fail(HTTP.invalid, { section, message, given });
const done = (section: Section, says: string) => ({ section, done: says });

/** Makes a change to the settings Postgres holds, and has the pages served from here say it at once. */
async function change(
	service: Supabase,
	adminId: string,
	action: AdminAction,
	metadata: { [key: string]: Json },
	run: () => PromiseLike<{ error: { message: string } | null }>,
): Promise<void> {
	await audited(service, adminId, { action, ...TARGET, targetId: '', metadata }, async () => {
		const { error } = await run();
		if (error) throw new Error(`The setting was not saved: ${error.message}`);
	});
	await siteStatus.renew();
}

const textOf = async (request: Request, field: string) =>
	String((await request.formData()).get(field) ?? '').trim();

export const actions: Actions = {
	signups: async ({ locals, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const paused = (await textOf(request, SIGNUPS_FORM.paused)) === 'true';
		await change(service, adminId, 'settings.signups', { paused }, () =>
			service.rpc('admin_pause_signups', { p_admin: adminId, p_paused: paused }),
		);
		return done('signups', paused ? 'New accounts are paused.' : 'New accounts can be made again.');
	},

	notice: async ({ locals, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const notice = await textOf(request, NOTICE_FORM.notice);
		if ([...notice].length > NOTICE_MAX_LENGTH) {
			return refused('notice', `A notice is up to ${NOTICE_MAX_LENGTH} characters.`, notice);
		}
		await change(service, adminId, 'settings.notice', { notice }, () =>
			service.rpc('admin_set_notice', { p_admin: adminId, p_notice: notice || null }),
		);
		return done('notice', notice ? 'Notice saved.' : 'Notice removed.');
	},

	reports: async ({ locals, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const given = await textOf(request, REPORT_EMAIL_FORM.email);
		const email = emailIn(given);
		if (!email) return refused('reports', 'Enter an email address.', given);
		await audited(
			service,
			adminId,
			{ action: 'settings.report_email', ...TARGET, targetId: '', metadata: { email } },
			() => setReportEmail(env.BLOBS, email),
		);
		return done('reports', 'Address saved.');
	},

	discord: async ({ locals, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const given = await textOf(request, DISCORD_FORM.invite);
		const invite = inviteIn(given);
		if (!invite) {
			return refused(
				'discord',
				'Enter a Discord invite link, such as https://discord.gg/abc123.',
				given,
			);
		}
		await change(service, adminId, 'settings.discord', { invite }, () =>
			service.rpc('admin_set_discord_invite', { p_admin: adminId, p_invite: invite }),
		);
		return done('discord', 'Discord link saved.');
	},
};
