// The rules the gallery and accounts are held to (PLAN D86, D95, D125, D130), as staff read them
// on the admin area's Rules page, by what they govern. Every figure is the one Postgres enforces,
// through `limits.ts`, which a test holds to its SQL, so the page cannot say one thing while the
// app does another.
import {
	FLAG_NOTE_MAX_LENGTH,
	FLAGS_PER_DAY,
	LISTING_ACCOUNT_DAYS,
	NAME_CHANGES_PER_DAY,
	NEW_WORLDS_PER_HOUR,
	VOTING_ACCOUNT_DAYS,
} from '../account/limits';

export interface Rule {
	name: string;
	text: string;
}

export interface RuleGroup {
	id: string;
	title: string;
	rules: readonly Rule[];
}

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

const FLAGS: RuleGroup = {
	id: 'flags',
	title: 'Flags and takedowns',
	rules: [
		{
			name: 'Reports',
			text: `Anyone signed in can report a listed world once, and another account once, with a reason and a note of up to ${FLAG_NOTE_MAX_LENGTH} characters.`,
		},
		{
			name: 'Report limit',
			text: `An account can send ${FLAGS_PER_DAY} reports a day, worlds and accounts together.`,
		},
		{ name: 'Copyright', text: 'Copyright claims go to support by email.' },
		{
			name: 'Review',
			text: 'A flag only queues a world for review. It never hides a world or takes it down.',
		},
		{
			name: 'Word check',
			text: 'A listed world’s name, description and place names are checked for profanity each time its card is drawn. A match is flagged with the names found. Once dismissed, the same names are not flagged again.',
		},
		{
			name: 'Staff email',
			text: 'Staff are emailed when a world or an account gets its first report waiting for review.',
		},
		{
			name: 'Takedown',
			text: 'The world becomes private and its owner is emailed the reason. The audit log records it first.',
		},
		{
			name: 'Takedown by link',
			text: 'Any world can be taken down by its link, for a complaint that came by email.',
		},
		{ name: 'Suspension', text: 'A suspended account’s worlds leave the gallery.' },
	],
};

const ACCOUNTS: RuleGroup = {
	id: 'accounts',
	title: 'Accounts',
	rules: [
		{
			name: 'Signing up',
			text: 'Signing up takes an emailed code or a sign-in provider, and passes a check against bots.',
		},
		{
			name: 'New worlds',
			text: `An account can make ${NEW_WORLDS_PER_HOUR} worlds an hour.`,
		},
		{
			name: 'Name changes',
			text: `An account can change its names ${NAME_CHANGES_PER_DAY} times a day, display name and username together.`,
		},
		{
			name: 'Reserved names',
			text: 'No one can take a name that reads as staff or as MapKiln.',
		},
	],
};

const LISTING: RuleGroup = {
	id: 'listing',
	title: 'Listing',
	rules: [
		{
			name: 'Wait',
			text: `An account can list a world ${days(LISTING_ACCOUNT_DAYS)} after signing up.`,
		},
		{
			name: 'Gallery',
			text: 'A listed world shows in Latest at once. Staff see it only once it is flagged.',
		},
		{
			name: 'After a takedown',
			text: 'The world cannot be shared again until staff lift the takedown.',
		},
	],
};

const VOTING: RuleGroup = {
	id: 'voting',
	title: 'Voting',
	rules: [
		{ name: 'Wait', text: `An account can vote ${days(VOTING_ACCOUNT_DAYS)} after signing up.` },
		{
			name: 'Votes',
			text: 'An account has one vote for each listed world, and can take it back. There are no downvotes.',
		},
		{ name: 'Own worlds', text: 'No one can vote for a world they own or are a member of.' },
		{
			name: 'Karma',
			text: 'An account’s karma is the votes on its listed worlds. It drops when a world leaves the gallery.',
		},
	],
};

const UNCHECKED: RuleGroup = {
	id: 'unchecked',
	title: 'Not checked automatically',
	rules: [
		{ name: 'Drawings', text: 'What is drawn in a world comes to review only by a flag.' },
		{ name: 'Other languages', text: 'The word check reads English only.' },
		{ name: 'Vote rings', text: 'Nothing looks for accounts that vote for each other.' },
	],
};

/** The groups in the two columns they stand in, of about one height; one under the other on a phone. */
export const RULE_COLUMNS: readonly (readonly RuleGroup[])[] = [
	[FLAGS, UNCHECKED],
	[LISTING, VOTING, ACCOUNTS],
];
