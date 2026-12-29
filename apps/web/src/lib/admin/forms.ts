// What the admin area's forms send (PLAN D46, D88), read alike by its server code and its pages.
import type { PaidTier } from '../account/plan';

/** The tier an admin grants one account and grant codes give: the one tier sold. */
export const GRANTED_TIER: PaidTier = 'supporter';

/** A grant of the tier to one account, for some days or for good. */
export const GRANT_FORM = { days: 'days', reason: 'reason' } as const;
export const END_FORM = { entitlement: 'entitlement', reason: 'reason' } as const;
/** Suspending, ending a suspension, or deleting an account, which is confirmed by its email. */
export const STANDING_FORM = { reason: 'reason', confirm: 'confirm' } as const;
/**
 * A world given to another account, named by its id or its email, brought back from the trash, or
 * taken down, for which it may be named by its link instead.
 */
export const WORLD_FORM = { world: 'world', link: 'link', to: 'to', reason: 'reason' } as const;
/** Dismissing an account's reports: the account, and why. */
export const REPORTS_FORM = { account: 'account', reason: 'reason' } as const;
export const SEARCH_PARAM = 'q';
/** What opening a world to read does, said wherever it is offered. */
export const OPEN_TO_READ_SAYS =
	'Opens the world read-only for 15 minutes. Its members do not see you there.';
/** What taking a world down does, said wherever it is offered. */
export const TAKE_DOWN_SAYS =
	'The world becomes private. It leaves the gallery, its link stops working and its owner is emailed the reason.';

export const REASON_MAX_LENGTH = 500;
export const QUERY_MAX_LENGTH = 200;
/** The longest grant in days, ten years; longer is for good. */
export const GRANT_MAX_DAYS = 3650;

/**
 * A batch of grant codes (PLAN D88): what it is for, a prefix, how many days, until when it
 * redeems, how many, and how many accounts each code is for.
 */
export const CODE_FORM = {
	batch: 'batch',
	prefix: 'prefix',
	days: 'days',
	expires: 'expires',
	count: 'count',
	uses: 'uses',
} as const;
/** The invite the site's /discord leads to. */
export const DISCORD_FORM = { invite: 'invite' } as const;
/** The notice over every page; none where it is left empty. */
export const NOTICE_FORM = { notice: 'notice' } as const;
/** Pausing new accounts, or taking them again. */
export const SIGNUPS_FORM = { paused: 'paused' } as const;
/** Where staff are told of reports. */
export const REPORT_EMAIL_FORM = { email: 'email' } as const;
/** Deleting a batch's codes: the batch, and why. */
export const DELETE_CODES_FORM = { batch: 'batch', reason: 'reason' } as const;
/** The batch whose codes the codes page shows. */
export const BATCH_PARAM = 'batch';
export const BATCH_MAX_LENGTH = 100;
export const PREFIX_MAX_LENGTH = 12;
/** The most codes one batch makes (`private.codes_per_batch_max()`). */
export const CODES_PER_BATCH_MAX = 1000;
/** The most uses one code is made for (`private.code_uses_max()`). */
export const CODE_USES_MAX = 100_000;
