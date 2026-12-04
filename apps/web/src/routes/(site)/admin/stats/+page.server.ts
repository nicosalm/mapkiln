import { requireAdmin } from '#lib/server/admin/access.js';
import { audited } from '#lib/server/admin/audit.js';
import { requireService } from '#lib/server/admin/service.js';
import { loadStats } from '#lib/server/admin/stats.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const stats = await audited(
		service,
		adminId,
		{ action: 'stats.view', targetType: 'stats', targetId: '' },
		() => loadStats(service),
	);
	return { stats };
};
