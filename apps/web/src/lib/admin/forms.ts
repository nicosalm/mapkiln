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

export const REASON_MAX_LENGTH = 500;
export const QUERY_MAX_LENGTH = 200;
/** The longest grant in days, ten years; longer is for good. */
export const GRANT_MAX_DAYS = 3650;
/** The product a founder's row names, which the founder mark reads (PLAN D87, D91). */
export const FOUNDER_PRODUCT = 'founder_lifetime';
