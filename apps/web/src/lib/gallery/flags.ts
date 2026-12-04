// Flags on a world in the gallery (PLAN D86): anyone signed in flags one once, with a reason,
// which queues it for staff to review in the admin area. Nothing changes until they do.
import type { SupabaseClient } from '@supabase/supabase-js';
import { check } from '../worlds/cloud';

export const FLAG_KINDS = ['spam', 'offensive', 'copyright', 'other'] as const;
export type FlagKind = (typeof FLAG_KINDS)[number];

export const FLAG_LABELS: Record<FlagKind, string> = {
	spam: 'Spam',
	offensive: 'Offensive',
	copyright: 'Copyright',
	other: 'Something else',
};

export function isFlagKind(value: unknown): value is FlagKind {
	return FLAG_KINDS.some((kind) => kind === value);
}

export async function flagWorld(
	client: SupabaseClient,
	worldId: string,
	kind: FlagKind,
	note: string,
): Promise<void> {
	check(await client.rpc('flag_world', { p_world_id: worldId, p_kind: kind, p_note: note }));
}

/** What the person signed in flagged the world as, if they have. */
export async function myFlag(
	client: SupabaseClient,
	worldId: string,
): Promise<FlagKind | undefined> {
	const kind = check<string | null>(await client.rpc('my_flag', { p_world_id: worldId }));
	return isFlagKind(kind) ? kind : undefined;
}
