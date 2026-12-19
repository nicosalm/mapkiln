// What an account may do (PLAN D48), asked for by key and never by a plan's name. Postgres works
// it out and holds every change to it (`my_entitlements`, supabase/migrations); the app reads it
// to say beforehand what a limit leaves room for.

import { z } from 'zod';
import type { Supabase } from '../supabase/types';
import { CloudError } from '../worlds/cloud';

/** A quota is a whole number, or null for no limit. */
const QuotaSchema = z.number().int().nonnegative().nullable();

export const EntitlementsSchema = z.object({
	maxWorlds: QuotaSchema,
	maxEditors: QuotaSchema,
	historyDays: QuotaSchema,
	exportPngPx: QuotaSchema,
	features: z.array(z.string()),
});

export type Entitlements = z.infer<typeof EntitlementsSchema>;
export type Quota = Exclude<keyof Entitlements, 'features'>;
/** What a tier adds beyond quotas, by the name config gives it. */
export const FEATURES = ['exportSvg', 'commercialUse'] as const;
export type Feature = (typeof FEATURES)[number];

export function can(held: Entitlements, feature: Feature): boolean {
	return held.features.includes(feature);
}

/** Whether the account holds every feature a tier adds: no plan would give it more to buy. */
export function holdsEveryFeature(held: Entitlements): boolean {
	return FEATURES.every((feature) => can(held, feature));
}

/** A quota, null for no limit. */
export function quota(held: Entitlements, key: Quota): number | null {
	return held[key];
}

/** Whether as many as `count` already leave room for one more. */
export function hasRoom(held: Entitlements, key: Quota, count: number): boolean {
	const most = held[key];
	return most === null || count < most;
}

/** Entitlements as this app reads them, or undefined for anything else. */
export function parseEntitlements(data: unknown): Entitlements | undefined {
	const parsed = EntitlementsSchema.safeParse(data);
	return parsed.success ? parsed.data : undefined;
}

/**
 * The signed-in account's entitlements, or undefined where Postgres gives none or gives what
 * this app does not read: the page then promises nothing, and Postgres still refuses past a limit.
 */
export async function myEntitlements(client: Supabase): Promise<Entitlements | undefined> {
	const { data, error } = await client.rpc('my_entitlements');
	if (error) throw new CloudError(error.message, error.code, error.hint);
	return parseEntitlements(data);
}

/**
 * The entitlements of a world's owner, for someone in the world: only a world's owner pays, so
 * what the world may be exported as follows their plan, whoever exports it.
 */
export async function worldEntitlements(
	client: Supabase,
	worldId: string,
): Promise<Entitlements | undefined> {
	const { data, error } = await client.rpc('world_entitlements', { p_world_id: worldId });
	if (error) throw new CloudError(error.message, error.code, error.hint);
	return parseEntitlements(data);
}

/** The free tier's entitlements, which anyone may read: a guest's, and a visitor's to a world. */
export async function freeEntitlements(client: Supabase): Promise<Entitlements | undefined> {
	const { data, error } = await client.rpc('free_entitlements');
	if (error) throw new CloudError(error.message, error.code, error.hint);
	return parseEntitlements(data);
}
