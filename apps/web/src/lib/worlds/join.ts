// What an invite link's answer means for whoever holds it (`accept_invite`).
import { CloudError, INVITE_FOR_ANOTHER_EMAIL, limitReached } from './cloud';

/** The link is gone: renewed, or its world deleted (`no_data_found`). */
export const INVITE_NO_LONGER_WORKS = 'P0002';

export type JoinRefusal = 'expired' | 'full' | 'other-email';

/** Why the link cannot be joined by, where it cannot; nothing for a failure it may be tried again after. */
export function joinRefusal(error: unknown): JoinRefusal | undefined {
	if (limitReached(error) === 'maxEditors') return 'full';
	if (!(error instanceof CloudError)) return undefined;
	if (error.code === INVITE_FOR_ANOTHER_EMAIL) return 'other-email';
	if (error.code === INVITE_NO_LONGER_WORKS) return 'expired';
	return undefined;
}
