import { requireAdmin } from '#lib/server/admin/access.js';
import { waitingFlags } from '#lib/server/admin/flags.js';
import { requireService } from '#lib/server/admin/service.js';
import { siteStatus } from '#lib/server/site-status-kept.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	requireAdmin(locals);
	return {
		waitingFlags: await waitingFlags(requireService()),
		notice: siteStatus.status.notice,
	};
};
