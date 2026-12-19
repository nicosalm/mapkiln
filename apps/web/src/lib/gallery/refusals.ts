// What a person is told when the gallery's rules refuse them (PLAN D130), by the limit Postgres
// names in its refusal: an account too new to list or to vote, or past its day's reports of worlds
// and people, which count together.
import { FLAGS_PER_DAY, LISTING_ACCOUNT_DAYS, VOTING_ACCOUNT_DAYS } from '../account/limits';
import { limitHint } from '../worlds/cloud';

const days = (count: number) => (count === 1 ? 'a day' : `${count} days`);

export const GALLERY_REFUSALS = {
	listingAge: `An account can list worlds in the gallery ${days(LISTING_ACCOUNT_DAYS)} after it signs up.`,
	votingAge: `An account can vote ${days(VOTING_ACCOUNT_DAYS)} after it signs up.`,
	flags: `An account can send ${FLAGS_PER_DAY} reports a day. Try again tomorrow.`,
} as const;

/** What to tell the person of a refusal by the gallery's rules, if it was one. */
export function galleryRefusal(error: unknown): string | undefined {
	const hint = limitHint(error);
	return hint && hint in GALLERY_REFUSALS
		? GALLERY_REFUSALS[hint as keyof typeof GALLERY_REFUSALS]
		: undefined;
}
