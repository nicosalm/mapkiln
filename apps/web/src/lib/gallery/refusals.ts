// What a person is told when the gallery's rules refuse them (PLAN D130), by the limit Postgres
// names in its refusal: an account too new to list or to vote, or past its day's reports of worlds
// and people, which count together.
import { FLAGS_PER_DAY, LISTING_ACCOUNT_DAYS, VOTING_ACCOUNT_DAYS } from '../account/limits';
import { LOCALE } from '../locale';
import { limitHint } from '../worlds/cloud';

const days = (count: number) => (count === 1 ? 'a day' : `${count} days`);
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const GALLERY_REFUSALS = {
	listingAge: `Your account must be at least ${days(LISTING_ACCOUNT_DAYS)} old to list worlds in the gallery.`,
	votingAge: `Your account must be at least ${days(VOTING_ACCOUNT_DAYS)} old to vote.`,
	flags: `An account can send ${FLAGS_PER_DAY} reports a day. Try again tomorrow.`,
} as const;

/** When an account made at `createdAt` can first list a world, in ms. Undefined if it already can. */
export function listingOpensAt(createdAt: string | undefined, nowMs: number): number | undefined {
	if (createdAt === undefined) return undefined;
	const opensAt = Date.parse(createdAt) + LISTING_ACCOUNT_DAYS * MS_PER_DAY;
	return opensAt > nowMs ? opensAt : undefined;
}

const listingDay = new Intl.DateTimeFormat(LOCALE, { month: 'long', day: 'numeric' });
const listingClock = new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit' });

/** That time inside a sentence: "on December 26 at 8:46 PM", or "today at 8:46 PM". */
export function listingTime(opensAtMs: number, nowMs: number): string {
	const day = listingDay.format(opensAtMs);
	const when = day === listingDay.format(nowMs) ? 'today' : `on ${day}`;
	return `${when} at ${listingClock.format(opensAtMs)}`;
}

/** What to tell the person of a refusal by the gallery's rules, if it was one. */
export function galleryRefusal(error: unknown): string | undefined {
	const hint = limitHint(error);
	return hint && hint in GALLERY_REFUSALS
		? GALLERY_REFUSALS[hint as keyof typeof GALLERY_REFUSALS]
		: undefined;
}
