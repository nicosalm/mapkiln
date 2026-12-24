// Round out (PLAN D150) lists what a world leaves unfinished as issues. Each issue is about one
// thing: a named one, or one large enough to ask for a name that has none. Issues are not
// stored: they are computed from the world and its map.
import { folded } from './find';
import { capitalized } from './names';
import { byText } from './text-order';

export const ROUND_OUT_LABEL = 'Round out';
export const ROUND_OUT_HINT = 'Step through what is unnamed, repeated, missing or without Details.';

/** The kinds of issue, in the order Round out steps through them. */
export const ISSUE_KINDS = [
	{ id: 'unplaced', label: 'Unplaced' },
	{ id: 'link', label: 'Broken links' },
	{ id: 'crowded', label: 'Names that do not fit' },
	{ id: 'duplicate', label: 'Duplicate names' },
	{ id: 'unnamed', label: 'Unnamed' },
	{ id: 'empty', label: 'Empty Details' },
] as const;

export type IssueKind = (typeof ISSUE_KINDS)[number]['id'];

/** A Details field that links to a thing the world no longer has. */
export interface BrokenLink {
	/** The field's label, such as "Capital". */
	label: string;
	/** The name of the removed thing, which the field keeps. */
	name: string;
}

/** What Round out reads of a named thing. */
export interface Rounded {
	id: string;
	name: string;
	/** Its kind in words, such as "town" or "forest". */
	noun: string;
	/** The thing it named is gone from the map. */
	unplaced: boolean;
	/** The map has no room for its name. */
	crowded: boolean;
	/** Its Details have a description or a filled field. */
	detailed: boolean;
	brokenLinks: readonly BrokenLink[];
}

/** A thing on the map with no name, as the engine lists it. */
export interface UnnamedThing {
	/** Stable while the thing stands as it is. */
	id: string;
	/** Its kind in words, such as "lake" or "forest". */
	noun: string;
}

export interface Issue {
	/** Stable while the issue stands: its kind and its thing. */
	key: string;
	kind: IssueKind;
	/** The named thing it is about. An unnamed thing has `unnamedId` in its place. */
	entityId?: string;
	unnamedId?: string;
	title: string;
	/** The thing's kind, capitalized: "Town". Empty where the title already says it. */
	noun: string;
	/** One sentence that says what is wrong. */
	note: string;
	/** Its place among the issues of its kind, where the kind has an order of its own. */
	rank?: number;
}

const KIND_ORDER = new Map<IssueKind, number>(ISSUE_KINDS.map(({ id }, index) => [id, index]));

/** Names are compared without case, accents or surrounding spaces. */
function nameKey(name: string): string {
	return folded(name.trim());
}

function duplicateNote(others: number): string {
	return others === 1 ? '1 other has the same name.' : `${others} others have the same name.`;
}

/**
 * Lists a world's issues, sorted by kind in the order of `ISSUE_KINDS`, then by name. A named
 * thing gets one issue for each kind that applies. An unplaced name gets only that issue,
 * because nothing else can be fixed until it is placed. Unnamed things keep the order they are
 * given in, which is the engine's: by kind, the largest first.
 */
export function issuesOf(
	things: readonly Rounded[],
	unnamed: readonly UnnamedThing[] = [],
): Issue[] {
	const sharing = new Map<string, number>();
	for (const { name } of things) sharing.set(nameKey(name), (sharing.get(nameKey(name)) ?? 0) + 1);
	const issues: Issue[] = [];
	const add = (thing: Rounded, kind: IssueKind, note: string, part = ''): void => {
		issues.push({
			key: `${kind}:${thing.id}${part}`,
			kind,
			entityId: thing.id,
			title: thing.name,
			noun: capitalized(thing.noun),
			note,
		});
	};
	for (const thing of things) {
		if (thing.unplaced) {
			add(thing, 'unplaced', `The ${thing.noun} is no longer on the map.`);
			continue;
		}
		for (const { label, name } of thing.brokenLinks) {
			add(thing, 'link', `${label}: ${name} was removed.`, `:${label}`);
		}
		if (thing.crowded) add(thing, 'crowded', 'Its name does not fit on the map.');
		const others = (sharing.get(nameKey(thing.name)) ?? 1) - 1;
		if (others > 0) add(thing, 'duplicate', duplicateNote(others));
		if (!thing.detailed) add(thing, 'empty', 'Its Details are empty.');
	}
	unnamed.forEach(({ id, noun }, rank) => {
		issues.push({
			key: `unnamed:${id}`,
			kind: 'unnamed',
			unnamedId: id,
			title: capitalized(noun),
			noun: '',
			note: 'It has no name.',
			rank,
		});
	});
	return issues.sort(
		(a, b) =>
			(KIND_ORDER.get(a.kind) ?? 0) - (KIND_ORDER.get(b.kind) ?? 0) ||
			(a.rank ?? 0) - (b.rank ?? 0) ||
			byText(a.title, b.title) ||
			(a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
	);
}

export function countsOf(issues: readonly Issue[]): Record<IssueKind, number> {
	const counts = Object.fromEntries(ISSUE_KINDS.map(({ id }) => [id, 0])) as Record<
		IssueKind,
		number
	>;
	for (const { kind } of issues) counts[kind] += 1;
	return counts;
}
