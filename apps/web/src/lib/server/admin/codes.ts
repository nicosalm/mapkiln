// Grant codes as the admin area makes and lists them (PLAN D88), through the service role: a
// batch made at once, each code single use, and the batches with how many of each are redeemed.
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
	BATCH_MAX_LENGTH,
	CODE_FORM,
	CODE_TIERS,
	CODES_PER_BATCH_MAX,
	GRANT_MAX_DAYS,
	PREFIX_MAX_LENGTH,
} from '../../admin/forms';
import { ADMIN_PAGE_ROWS } from '../../admin/paging';
import type { Page } from '../../paging';
import { pageSchema } from './accounts';

const NONE = '';

const BatchFormSchema = z.object({
	batch: z.string().trim().min(1).max(BATCH_MAX_LENGTH),
	prefix: z
		.string()
		.trim()
		.max(PREFIX_MAX_LENGTH)
		.regex(/^[A-Za-z0-9]*$/),
	tier: z.enum(CODE_TIERS),
	days: z.union([z.literal(NONE), z.coerce.number().int().min(1).max(GRANT_MAX_DAYS)]),
	expires: z.union([z.literal(NONE), z.iso.date()]),
	count: z.coerce.number().int().min(1).max(CODES_PER_BATCH_MAX),
});

export interface BatchOrder {
	batch: string;
	prefix?: string;
	tier: (typeof CODE_TIERS)[number];
	/** How long the tier lasts from redeeming; none for good. */
	days?: number;
	/** The day after which the codes no longer redeem, `YYYY-MM-DD`; none for never. */
	expires?: string;
	count: number;
}

/** What the form asks for, or none where any of it does not hold. */
export function parseBatch(form: FormData): BatchOrder | undefined {
	const field = (name: string) => String(form.get(name) ?? NONE);
	const parsed = BatchFormSchema.safeParse({
		batch: field(CODE_FORM.batch),
		prefix: field(CODE_FORM.prefix),
		tier: field(CODE_FORM.tier),
		days: field(CODE_FORM.days),
		expires: field(CODE_FORM.expires),
		count: field(CODE_FORM.count),
	});
	if (!parsed.success) return undefined;
	const { batch, prefix, tier, days, expires, count } = parsed.data;
	return {
		batch,
		prefix: prefix || undefined,
		tier,
		days: days === NONE ? undefined : days,
		expires: expires === NONE ? undefined : expires,
		count,
	};
}

/** The last moment a code still redeems: the end of the day it expires, by UTC. */
function endOfDay(day: string): string {
	return `${day}T23:59:59.999Z`;
}

export async function makeCodes(
	service: SupabaseClient,
	adminId: string,
	order: BatchOrder,
): Promise<string[]> {
	const { data, error } = await service.rpc('admin_make_codes', {
		p_admin: adminId,
		p_batch: order.batch,
		p_prefix: order.prefix ?? null,
		p_tier: order.tier,
		p_days: order.days ?? null,
		p_expires_at: order.expires ? endOfDay(order.expires) : null,
		p_count: order.count,
	});
	if (error) throw new Error(error.message);
	return z.array(z.string()).parse(data);
}

const BatchSchema = z.object({
	batch: z.string(),
	tier: z.enum(CODE_TIERS),
	days: z.number().nullable(),
	expiresAt: z.string().nullable(),
	made: z.number(),
	redeemed: z.number(),
	madeAt: z.string(),
});

export type CodeBatch = z.infer<typeof BatchSchema>;

/** The batches made, the newest first, a page at a time. */
export async function codeBatches(
	service: SupabaseClient,
	pageIndex: number,
): Promise<Page<CodeBatch>> {
	const { data, error } = await service.rpc('admin_batches', {
		p_limit: ADMIN_PAGE_ROWS,
		p_offset: pageIndex * ADMIN_PAGE_ROWS,
	});
	if (error) throw new Error(error.message);
	return pageSchema(BatchSchema).parse(data);
}

const BatchCodesSchema = z.array(
	z.object({ code: z.string(), redeemed_at: z.string().nullable() }),
);

/** A batch's codes as made, each with whether it is redeemed. */
export async function batchCodes(
	service: SupabaseClient,
	batch: string,
): Promise<{ code: string; redeemed: boolean }[]> {
	const { data, error } = await service.rpc('admin_batch_codes', { p_batch: batch });
	if (error) throw new Error(error.message);
	return BatchCodesSchema.parse(data).map((row) => ({
		code: row.code,
		redeemed: row.redeemed_at !== null,
	}));
}
