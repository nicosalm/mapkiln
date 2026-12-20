// Grant codes as the admin area makes, lists and deletes them (PLAN D88), through the service
// role: a batch made at once, each code for a number of uses, the batches with how many of their
// uses are redeemed, who redeemed a batch's codes, and a batch deleted but for the codes already
// redeemed.

import { z } from 'zod';
import { PAID_TIERS } from '../../account/plan';
import {
	BATCH_MAX_LENGTH,
	CODE_FORM,
	CODE_USES_MAX,
	CODES_PER_BATCH_MAX,
	GRANT_MAX_DAYS,
	GRANTED_TIER,
	PREFIX_MAX_LENGTH,
} from '../../admin/forms';
import { ADMIN_PAGE_ROWS } from '../../admin/paging';
import type { Page } from '../../paging';
import type { Supabase } from '../../supabase/types';
import { pageSchema } from './accounts';

const NONE = '';

const BatchFormSchema = z.object({
	batch: z.string().trim().min(1).max(BATCH_MAX_LENGTH),
	prefix: z
		.string()
		.trim()
		.max(PREFIX_MAX_LENGTH)
		.regex(/^[A-Za-z0-9]*$/),
	days: z.union([z.literal(NONE), z.coerce.number().int().min(1).max(GRANT_MAX_DAYS)]),
	expires: z.union([z.literal(NONE), z.iso.date()]),
	count: z.coerce.number().int().min(1).max(CODES_PER_BATCH_MAX),
	uses: z.coerce.number().int().min(1).max(CODE_USES_MAX),
});

export interface BatchOrder {
	batch: string;
	prefix?: string;
	/** How long the tier lasts from redeeming; none for good. */
	days?: number;
	/** The day after which the codes no longer redeem, `YYYY-MM-DD`; none for never. */
	expires?: string;
	count: number;
	/** How many accounts may redeem each code, each once. */
	uses: number;
}

/** What the form asks for, or none where any of it does not hold. */
export function parseBatch(form: FormData): BatchOrder | undefined {
	const field = (name: string) => String(form.get(name) ?? NONE);
	const parsed = BatchFormSchema.safeParse({
		batch: field(CODE_FORM.batch),
		prefix: field(CODE_FORM.prefix),
		days: field(CODE_FORM.days),
		expires: field(CODE_FORM.expires),
		count: field(CODE_FORM.count),
		uses: field(CODE_FORM.uses),
	});
	if (!parsed.success) return undefined;
	const { batch, prefix, days, expires, count, uses } = parsed.data;
	return {
		batch,
		prefix: prefix || undefined,
		days: days === NONE ? undefined : days,
		expires: expires === NONE ? undefined : expires,
		count,
		uses,
	};
}

/** The last moment a code still redeems: the end of the day it expires, by UTC. */
function endOfDay(day: string): string {
	return `${day}T23:59:59.999Z`;
}

export async function makeCodes(
	service: Supabase,
	adminId: string,
	order: BatchOrder,
): Promise<string[]> {
	const { data, error } = await service.rpc('admin_make_codes', {
		p_admin: adminId,
		p_batch: order.batch,
		p_prefix: order.prefix ?? null,
		p_tier: GRANTED_TIER,
		p_days: order.days ?? null,
		p_expires_at: order.expires ? endOfDay(order.expires) : null,
		p_count: order.count,
		p_uses: order.uses,
	});
	if (error) throw new Error(error.message);
	return z.array(z.string()).parse(data);
}

const BatchSchema = z.object({
	batch: z.string(),
	tier: z.enum(PAID_TIERS),
	days: z.number().nullable(),
	expiresAt: z.string().nullable(),
	/** How many codes are in it. */
	made: z.number(),
	/** The uses each code was made for. */
	usesEach: z.number(),
	/** The uses of all its codes, and how many of them are redeemed. */
	uses: z.number(),
	redeemed: z.number(),
	madeAt: z.string(),
});

export type CodeBatch = z.infer<typeof BatchSchema>;

/** The batches made, the newest first, a page at a time. */
export async function codeBatches(service: Supabase, pageIndex: number): Promise<Page<CodeBatch>> {
	const { data, error } = await service.rpc('admin_batches', {
		p_limit: ADMIN_PAGE_ROWS,
		p_offset: pageIndex * ADMIN_PAGE_ROWS,
	});
	if (error) throw new Error(error.message);
	return pageSchema(BatchSchema).parse(data);
}

const BatchCodeSchema = z.object({
	code: z.string(),
	uses: z.number(),
	max_uses: z.number(),
	redeemable: z.boolean(),
});

export interface BatchCode {
	code: string;
	/** How many times it was redeemed, of the uses it was made for. */
	uses: number;
	maxUses: number;
	/** Whether it has uses left and has not expired. */
	redeemable: boolean;
}

/** A batch's codes as made. */
export async function batchCodes(service: Supabase, batch: string): Promise<BatchCode[]> {
	const { data, error } = await service.rpc('admin_batch_codes', { p_batch: batch });
	if (error) throw new Error(error.message);
	return z
		.array(BatchCodeSchema)
		.parse(data)
		.map((row) => ({
			code: row.code,
			uses: row.uses,
			maxUses: row.max_uses,
			redeemable: row.redeemable,
		}));
}

const RedemptionSchema = z.object({
	accountId: z.uuid(),
	name: z.string().nullable(),
	username: z.string(),
	email: z.string().nullable(),
	code: z.string(),
	redeemedAt: z.string(),
});

export type Redemption = z.infer<typeof RedemptionSchema>;

/** Who redeemed a batch's codes, the newest first, a page at a time. */
export async function batchRedemptions(
	service: Supabase,
	batch: string,
	pageIndex: number,
): Promise<Page<Redemption>> {
	const { data, error } = await service.rpc('admin_batch_redemptions', {
		p_batch: batch,
		p_limit: ADMIN_PAGE_ROWS,
		p_offset: pageIndex * ADMIN_PAGE_ROWS,
	});
	if (error) throw new Error(error.message);
	return pageSchema(RedemptionSchema).parse(data);
}

const DeletedSchema = z.object({ deleted: z.number(), ended: z.number() });

/** Deletes a batch's codes never redeemed and ends the rest; how many of each. */
export async function deleteCodes(
	service: Supabase,
	batch: string,
): Promise<z.infer<typeof DeletedSchema>> {
	const { data, error } = await service.rpc('admin_delete_codes', { p_batch: batch });
	if (error) throw new Error(error.message);
	return DeletedSchema.parse(data);
}

const counted = (count: number) =>
	count === 1 ? '1 code' : `${count.toLocaleString('en-US')} codes`;

/** What deleting a batch did, in a sentence or two. */
export function deletedSays({ deleted, ended }: { deleted: number; ended: number }): string {
	const said = [
		deleted > 0 ? `Deleted ${counted(deleted)}.` : '',
		ended > 0 ? `${counted(ended)} with uses left can no longer be redeemed.` : '',
	].filter(Boolean);
	return said.length > 0 ? said.join(' ') : 'No code in this batch could still be redeemed.';
}
