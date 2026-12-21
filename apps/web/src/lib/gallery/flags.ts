// Flags on a world in the gallery (PLAN D86, D130): anyone signed in flags one once, with a reason,
// and at most so many a day, which queues it for staff to review in the admin area, telling them
// of a world's first. Nothing changes until they review it.
import type { Supabase } from '../supabase/types';
import { check, ShownError } from '../worlds/cloud';

export const FLAG_KINDS = ['spam', 'offensive', 'copyright', 'other'] as const;
export type FlagKind = (typeof FLAG_KINDS)[number];

export const FLAG_LABELS: Record<FlagKind, string> = {
	offensive: 'Inappropriate content',
	spam: 'Spam',
	copyright: 'Copyright infringement',
	other: 'Other',
};

export function isFlagKind(value: unknown): value is FlagKind {
	return FLAG_KINDS.some((kind) => kind === value);
}

/** Where a flag is sent: the server records it under the person's session and tells staff of a world's first. */
export const flagPath = (worldId: string) => `/api/gallery/${worldId}/flag`;

/** Flags a world; a refusal comes back as words for the person. */
export async function flagWorld(
	worldId: string,
	kind: FlagKind,
	note: string,
	send: typeof fetch = fetch,
): Promise<void> {
	const response = await send(flagPath(worldId), {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ kind, note }),
	});
	if (response.ok) return;
	const said = (await response.json().catch(() => undefined)) as { message?: string } | undefined;
	if (said?.message) throw new ShownError(said.message);
	throw new Error(`Flagging answered ${response.status}`);
}

/** What the person signed in flagged the world as, if they have. */
export async function myFlag(client: Supabase, worldId: string): Promise<FlagKind | undefined> {
	const kind = check<string | null>(await client.rpc('my_flag', { p_world_id: worldId }));
	return isFlagKind(kind) ? kind : undefined;
}
