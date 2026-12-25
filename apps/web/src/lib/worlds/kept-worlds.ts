// The account's worlds as Your worlds last listed them, kept with the account so the page draws
// them from its first frame while it lists them anew (PLAN D124), and gone with the account.
import { z } from 'zod';
import { type Entitlements, EntitlementsSchema } from '../account/entitlements';
import { ACCOUNT_KEPT_PREFIX } from '../account/remembered';
import { kept } from '../kept';
import { type CloudWorld, CloudWorldSchema } from './cloud';

const listed = kept(
	`${ACCOUNT_KEPT_PREFIX}worlds`,
	z.object({
		accountId: z.string(),
		worlds: z.array(CloudWorldSchema),
		entitlements: EntitlementsSchema.optional(),
	}),
);

/** Every world the account is in, as Postgres lists them, and what the account may own. */
export interface ListedWorlds {
	worlds: CloudWorld[];
	entitlements?: Entitlements;
}

export function keepWorlds(accountId: string, { worlds, entitlements }: ListedWorlds): void {
	listed.keep({ accountId, worlds, entitlements });
}

/** The account's worlds as last listed in this browser; none where they were not, or cannot be read. */
export function keptWorlds(accountId: string): ListedWorlds | undefined {
	const found = listed.read();
	return found?.accountId === accountId
		? { worlds: found.worlds, entitlements: found.entitlements }
		: undefined;
}

/** A world of the account's as last listed in this browser, unless it was in the trash. */
export function keptWorld(accountId: string, worldId: string): CloudWorld | undefined {
	return keptWorlds(accountId)?.worlds.find(
		({ id, deletedAt }) => id === worldId && deletedAt === undefined,
	);
}

/** Forgets a world the account turns out to be in no longer, so it is asked for when next opened. */
export function forgetKeptWorld(accountId: string, worldId: string): void {
	const found = keptWorlds(accountId);
	if (!found) return;
	keepWorlds(accountId, { ...found, worlds: found.worlds.filter(({ id }) => id !== worldId) });
}
