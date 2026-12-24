// The display name other people see in a world. An account made by email starts as Mapmaker until
// the person chooses a name.
import { UNNAMED_USER } from './initials';
import { DEFAULT_DISPLAY_NAME } from './limits';
import type { Account } from './session.svelte';

type Named = Pick<Account, 'displayName'>;

/** Whether the account still has the name every account starts with, or none. */
export function needsName(account: Named | undefined): boolean {
	if (!account) return false;
	return (account.displayName ?? DEFAULT_DISPLAY_NAME) === DEFAULT_DISPLAY_NAME;
}

/** The name others see beside the person's pointer. It is never their email address. */
export function shownName(account: Named): string {
	return account.displayName ?? UNNAMED_USER;
}
