// Grant codes in the admin area (PLAN D88): reading the batches and a batch's codes, and making a
// batch, each kept in the audit log before it runs.
import { fail } from '@sveltejs/kit';
import { BATCH_PARAM } from '#lib/admin/forms.js';
import { requireAdmin } from '#lib/server/admin/access.js';
import { audited } from '#lib/server/admin/audit.js';
import { batchCodes, loadBatches, makeCodes, parseBatch } from '#lib/server/admin/codes.js';
import { requireService } from '#lib/server/admin/service.js';
import type { Actions, PageServerLoad } from './$types';

const HTTP = { invalid: 422 } as const;

export const load: PageServerLoad = async ({ locals, url }) => {
	const adminId = requireAdmin(locals);
	const service = requireService();
	const batch = url.searchParams.get(BATCH_PARAM) ?? undefined;
	return audited(
		service,
		adminId,
		{ action: 'codes.view', targetType: 'codes', targetId: batch ?? '' },
		async () => ({
			batches: await loadBatches(service),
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
				message:
					'Give what the batch is for and how many, a prefix of letters and digits, and days of 1 or more.',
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
					tier: order.tier,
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
