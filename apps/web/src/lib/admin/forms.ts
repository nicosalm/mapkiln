// What the admin area's forms send (PLAN D46, D88), read alike by its server code and its pages.

/** What an admin may grant one account: a tier, for some days or for good, or the founder lifetime. */
export const GRANTABLE = ['regular', 'ultimate', 'founder'] as const;
export type Grantable = (typeof GRANTABLE)[number];
export const GRANT_LABELS: Record<Grantable, string> = {
	regular: 'Regular',
	ultimate: 'Ultimate',
	founder: 'Founder lifetime',
};

export const GRANT_FORM = { what: 'what', days: 'days', reason: 'reason' } as const;
export const END_FORM = { entitlement: 'entitlement', reason: 'reason' } as const;
/** Suspending, ending a suspension, or deleting an account, which is confirmed by its email. */
export const STANDING_FORM = { reason: 'reason', confirm: 'confirm' } as const;
/** A world given to another account, named by its id or its email, or brought back from the trash. */
export const WORLD_FORM = { world: 'world', to: 'to', reason: 'reason' } as const;
export const SEARCH_PARAM = 'q';
/** What opening a world to read does, said wherever it is offered. */
export const OPEN_TO_READ_SAYS =
	'Opens the world read-only for 15 minutes. Its members do not see you there.';

export const REASON_MAX_LENGTH = 500;
export const QUERY_MAX_LENGTH = 200;
/** The longest grant in days, ten years; longer is for good. */
export const GRANT_MAX_DAYS = 3650;
export { FOUNDER_PRODUCT } from '../account/marks';

/** A batch of grant codes (PLAN D88): what it is for, a prefix, the tier, how many days, until when it redeems, how many. */
export const CODE_FORM = {
	batch: 'batch',
	prefix: 'prefix',
	tier: 'tier',
	days: 'days',
	expires: 'expires',
	count: 'count',
} as const;
export const CODE_TIERS = ['regular', 'ultimate'] as const;
/** The batch whose codes the codes page shows. */
export const BATCH_PARAM = 'batch';
export const BATCH_MAX_LENGTH = 100;
export const PREFIX_MAX_LENGTH = 12;
/** The most codes one batch makes (`private.codes_per_batch_max()`). */
export const CODES_PER_BATCH_MAX = 1000;
