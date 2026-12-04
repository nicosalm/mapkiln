import { QUERY_MAX_LENGTH, SEARCH_PARAM } from '#lib/admin/forms.js';
import { requireAdmin } from '#lib/server/admin/access.js';
import { findAccounts } from '#lib/server/admin/accounts.js';
import { audited } from '#lib/server/admin/audit.js';
import { requireService } from '#lib/server/admin/service.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const query = (url.searchParams.get(SEARCH_PARAM) ?? '').trim().slice(0, QUERY_MAX_LENGTH);
	const accounts = await audited(
		service,
		adminId,
		{ action: 'account.search', targetType: 'query', targetId: query },
		() => findAccounts(service, query),
	);
	return { query, accounts };
};
