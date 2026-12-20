// Grant codes in the admin area (PLAN D88): reading the batches and a batch's codes, making a
// batch and deleting one, each kept in the audit log before it runs.
import { fail } from '@sveltejs/kit';
import {
	BATCH_PARAM,
	CODE_USES_MAX,
	CODES_PER_BATCH_MAX,
	DELETE_CODES_FORM,
	GRANT_MAX_DAYS,
	GRANTED_TIER,
	PREFIX_MAX_LENGTH,
} from '#lib/admin/forms.js';
import { PAGE_PARAMS } from '#lib/admin/paging.js';
import { pageIndexOf } from '#lib/paging.js';
import { requireAdmin } from '#lib/server/admin/access.js';
import { parseReason } from '#lib/server/admin/accounts.js';
import { audited } from '#lib/server/admin/audit.js';
import {
	batchCodes,
	batchRedemptions,
	codeBatches,
	deleteCodes,
	deletedSays,
	makeCodes,
	parseBatch,
} from '#lib/server/admin/codes.js';
import { requireService } from '#lib/server/admin/service.js';
import type { Actions, PageServerLoad } from './$types';

const HTTP = { invalid: 422 } as const;
const NO_REASON = 'Enter a reason.';

export const load: PageServerLoad = async ({ locals, url }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const batch = url.searchParams.get(BATCH_PARAM) ?? undefined;
	const pageIndex = pageIndexOf(url.searchParams.get(PAGE_PARAMS.page));
	const redeemedIndex = pageIndexOf(url.searchParams.get(PAGE_PARAMS.redeemed));
	return audited(
		service,
		adminId,
		{ action: 'codes.view', targetType: 'codes', targetId: batch ?? '' },
		async () => {
			const [batches, shown] = await Promise.all([
				codeBatches(service, pageIndex),
				batch
					? Promise.all([
							batchCodes(service, batch),
							batchRedemptions(service, batch, redeemedIndex),
						]).then(([codes, redemptions]) => ({ batch, codes, redemptions, redeemedIndex }))
					: undefined,
			]);
			return { batches, pageIndex, shown };
		},
	);
};

export const actions: Actions = {
	make: async ({ locals, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const order = parseBatch(await request.formData());
		if (!order) {
			return fail(HTTP.invalid, {
				message: `Enter a batch name, a number of codes from 1 to ${CODES_PER_BATCH_MAX.toLocaleString('en-US')} and uses per code from 1 to ${CODE_USES_MAX.toLocaleString('en-US')}. A prefix is up to ${PREFIX_MAX_LENGTH} letters or digits, and days are a whole number from 1 to ${GRANT_MAX_DAYS.toLocaleString('en-US')}.`,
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
					uses: order.uses,
				},
			},
			() => makeCodes(service, adminId, order),
		);
		return {
			made: {
				batch: order.batch,
				codes: codes.map((code) => ({ code, uses: 0, maxUses: order.uses, redeemable: true })),
			},
		};
	},

	delete: async ({ locals, request }) => {
		const adminId = requireAdmin(locals);
		const service = requireService();
		const form = await request.formData();
		const batch = String(form.get(DELETE_CODES_FORM.batch) ?? '');
		const reason = parseReason(form);
		if (!reason || !batch) return fail(HTTP.invalid, { refused: NO_REASON });
		const result = await audited(
			service,
			adminId,
			{ action: 'codes.delete', targetType: 'codes', targetId: batch, reason },
			() => deleteCodes(service, batch),
		);
		return { done: deletedSays(result) };
	},
};
