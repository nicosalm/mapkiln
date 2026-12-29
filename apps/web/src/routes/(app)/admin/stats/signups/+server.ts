// Who signed up over some days, for the dialog behind a column of Stats (PLAN D49).
import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { SIGNUPS_DAYS_PARAM, SIGNUPS_FROM_PARAM } from '#lib/admin/signup-range.js';
import { requireAdmin } from '#lib/server/admin/access.js';
import { audited } from '#lib/server/admin/audit.js';
import { requireService } from '#lib/server/admin/service.js';
import { loadSignups } from '#lib/server/admin/stats.js';
import type { RequestHandler } from './$types';

const WEEK_DAYS = 7;
const HTTP = { invalid: 422 } as const;
const AskedSchema = z.object({
	from: z.iso.date(),
	days: z.coerce.number().int().min(1).max(WEEK_DAYS),
});

export const GET: RequestHandler = async ({ locals, url }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const asked = AskedSchema.safeParse({
		from: url.searchParams.get(SIGNUPS_FROM_PARAM),
		days: url.searchParams.get(SIGNUPS_DAYS_PARAM),
	});
	if (!asked.success) error(HTTP.invalid, 'Name a day and how many follow it.');
	const { from, days } = asked.data;
	const signups = await audited(
		service,
		adminId,
		{ action: 'stats.signups', targetType: 'stats', targetId: from, metadata: { days } },
		() => loadSignups(service, from, days),
	);
	return json(signups, { headers: { 'cache-control': 'no-store' } });
};
