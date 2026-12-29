// The spans of sign-ups the admin area's stats draw (PLAN D49), read by its server and its page:
// a month by the day, or a year by the week, its 364 days exactly 52 of them, chosen by the page's
// address so a view can be linked to and kept on reloading.

export const SIGNUP_RANGES = { month: 30, year: 364 } as const;
export type SignupRange = keyof typeof SIGNUP_RANGES;
export const SIGNUP_RANGE_PARAM = 'signups';
/** Where the accounts behind a column are read, from a day and over how many. */
export const SIGNUPS_PATH = '/admin/stats/signups';
export const SIGNUPS_FROM_PARAM = 'from';
export const SIGNUPS_DAYS_PARAM = 'days';

export function signupRangeOf(asked: string | null): SignupRange {
	return asked === 'year' ? 'year' : 'month';
}
