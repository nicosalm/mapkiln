import { QUERY_MAX_LENGTH, SEARCH_PARAM } from '#lib/admin/forms.js';
import { PAGE_PARAMS } from '#lib/admin/paging.js';
import { pageIndexOf } from '#lib/paging.js';
import { requireAdmin } from '#lib/server/admin/access.js';
import { listAccounts } from '#lib/server/admin/accounts.js';
import { audited } from '#lib/server/admin/audit.js';
import { requireService } from '#lib/server/admin/service.js';
import { isStaff } from '#lib/server/staff.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const query = (url.searchParams.get(SEARCH_PARAM) ?? '').trim().slice(0, QUERY_MAX_LENGTH);
	const pageIndex = pageIndexOf(url.searchParams.get(PAGE_PARAMS.page));
	const found = await audited(
		service,
		adminId,
		{ action: 'account.search', targetType: 'query', targetId: query },
		() => listAccounts(service, query, pageIndex),
	);
	const items = found.items.map((account) => ({ ...account, staff: isStaff(account.id) }));
	return { query, pageIndex, accounts: { total: found.total, items } };
};
