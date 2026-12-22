// The rules the gallery and accounts are held to (PLAN D86, D95, D125, D130), as staff read them
// on the admin area's Rules page. Every figure is the one Postgres enforces, through `limits.ts`,
// which a test holds to its SQL, so the page cannot say one thing while the app does another.
import {
	FLAG_NOTE_MAX_LENGTH,
	FLAGS_PER_DAY,
	LISTING_ACCOUNT_DAYS,
	NAME_CHANGES_PER_DAY,
	NEW_WORLDS_PER_HOUR,
	STRIKES_TO_CLOSE,
	VOTING_ACCOUNT_DAYS,
} from '../account/limits';

export interface RuleGroup {
	id: string;
	title: string;
	rules: readonly string[];
}

const days = (count: number) => (count === 1 ? 'a day' : `${count} days`);

export const RULE_GROUPS: readonly RuleGroup[] = [
	{
		id: 'listing',
		title: 'Listing',
		rules: [
			`An account can list worlds in the gallery ${days(LISTING_ACCOUNT_DAYS)} after it signs up.`,
			'A listed world shows in Latest as soon as it is listed. Staff see it only once it is flagged.',
			'A world that was taken down cannot be shared again until staff lift the takedown.',
		],
	},
	{
		id: 'voting',
		title: 'Voting',
		rules: [
			'An account votes once for each listed world, and can take the vote back. There are no downvotes.',
			`An account can vote ${days(VOTING_ACCOUNT_DAYS)} after it signs up.`,
			'No one votes for a world they own or are a member of.',
			'An owner’s karma is the votes on their listed worlds, and drops when a world leaves the gallery.',
		],
	},
	{
		id: 'flags',
		title: 'Flags and takedowns',
		rules: [
			`Anyone signed in can report a listed world once, and another account once, with a reason and a note of up to ${FLAG_NOTE_MAX_LENGTH} characters. A copyright claim is sent as a copyright notice instead.`,
			`An account can send ${FLAGS_PER_DAY} reports a day, of worlds and accounts together.`,
			'A flag only queues the world for review here. Flags never hide or take down a world on their own.',
			'A listed world’s name, description and place names are read for profanity each time its card is drawn. A match is flagged as inappropriate content with the names found, and is not flagged again for the same names once dismissed.',
			'Staff are emailed when a world or an account gets its first report waiting for review (MODERATION_EMAIL).',
			'A takedown is written to the audit log before it runs, makes the world private and emails its owner the reason.',
			`${STRIKES_TO_CLOSE} standing copyright takedowns close an account.`,
			'A suspended account’s worlds leave the gallery.',
		],
	},
	{
		id: 'accounts',
		title: 'Accounts',
		rules: [
			'Signing up takes an emailed code or a sign-in provider, and passes a Turnstile check against bots.',
			`An account can make ${NEW_WORLDS_PER_HOUR} worlds an hour.`,
			`A display name and username can change ${NAME_CHANGES_PER_DAY} times a day in total.`,
			'Names that would read as staff or as MapKiln are reserved.',
		],
	},
	{
		id: 'unchecked',
		title: 'Not checked automatically',
		rules: [
			'A world’s drawing is not checked, and the word check reads English only. Anything else comes to review by a flag.',
			'Votes are not checked for rings beyond the account age above.',
		],
	},
];
