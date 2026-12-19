// Grant codes in the admin area (PLAN D88): reading the batches and a batch's codes, and making a
// batch, each kept in the audit log before it runs.
import { fail } from '@sveltejs/kit';
import {
	BATCH_PARAM,
	CODES_PER_BATCH_MAX,
	GRANT_MAX_DAYS,
	GRANTED_TIER,
	PREFIX_MAX_LENGTH,
} from '#lib/admin/forms.js';
import { PAGE_PARAMS } from '#lib/admin/paging.js';
import { pageIndexOf } from '#lib/paging.js';
import { requireAdmin } from '#lib/server/admin/access.js';
import { audited } from '#lib/server/admin/audit.js';
import { batchCodes, codeBatches, makeCodes, parseBatch } from '#lib/server/admin/codes.js';
import { requireService } from '#lib/server/admin/service.js';
import type { Actions, PageServerLoad } from './$types';

const HTTP = { invalid: 422 } as const;

export const load: PageServerLoad = async ({ locals, url }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const batch = url.searchParams.get(BATCH_PARAM) ?? undefined;
	const pageIndex = pageIndexOf(url.searchParams.get(PAGE_PARAMS.page));
	return audited(
		service,
		adminId,
		{ action: 'codes.view', targetType: 'codes', targetId: batch ?? '' },
		async () => ({
			batches: await codeBatches(service, pageIndex),
			pageIndex,
			shown: batch ? { batch, codes: await batchCodes(service, batch) } : undefined,
		}),
	);
};

export const actions: Actions = {
	make: async ({ locals, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const order = parseBatch(await request.formData());
		if (!order) {
			return fail(HTTP.invalid, {
				message: `Enter a batch name and a number of codes from 1 to ${CODES_PER_BATCH_MAX.toLocaleString('en-US')}. A prefix is up to ${PREFIX_MAX_LENGTH} letters or digits, and days are a whole number from 1 to ${GRANT_MAX_DAYS.toLocaleString('en-US')}.`,
			});
		}
		const codes = await audited(
			service,
			adminId,
			{
				action: 'codes.make',
				targetType: 'codes',
				targetId: order.batch,
				reason: order.batch,
				metadata: {
					tier: GRANTED_TIER,
					days: order.days ?? null,
					expires: order.expires ?? null,
					count: order.count,
				},
			},
			() => makeCodes(service, adminId, order),
		);
		return {
			made: { batch: order.batch, codes: codes.map((code) => ({ code, redeemed: false })) },
		};
	},
};
