// Finding a name by typing part of it. Letters are compared without case or accents, so "ash"
// finds "Ashbury" and "Ålesund" is found by "ale"; a name the typed letters begin is listed
// before one where they begin a later word, and that before one they only stand inside.
import { byText } from './text-order';

/** How many names a search lists at the most. */
export const MOST_FOUND = 8;

/** Another name of a thing, and the label of the field that holds it ("Also known as"). */
export interface OtherName {
	label: string;
	name: string;
}

/** Something on the map a name can be found for. */
export interface Findable {
	id: string;
	name: string;
	/** What else it is called, which is searched as well. */
	otherName?: OtherName;
}

/** How well a name answers what was typed, the best first. */
const MATCH = { whole: 0, start: 1, word: 2, inside: 3 } as const;

const MARKS = /\p{M}/gu;
const WORD_EDGE = /[^\p{L}\p{N}]/u;

/** Letters as they are compared: in lower case, without accents. */
export function folded(text: string): string {
	return text.normalize('NFD').replace(MARKS, '').toLowerCase();
}

function matchOf(name: string, wanted: string): number | undefined {
	if (name === wanted) return MATCH.whole;
	let at = name.indexOf(wanted);
	if (at < 0) return undefined;
	if (at === 0) return MATCH.start;
	while (at > 0) {
		if (WORD_EDGE.test(name[at - 1] ?? '')) return MATCH.word;
		at = name.indexOf(wanted, at + 1);
	}
	return MATCH.inside;
}

/**
 * How well a thing answers what was typed. A match in its other name counts for less than any
 * match in its name.
 */
function answerOf({ name, otherName }: Findable, wanted: string): number | undefined {
	const byName = matchOf(folded(name), wanted);
	if (byName !== undefined || otherName === undefined) return byName;
	const byOther = matchOf(folded(otherName.name), wanted);
	return byOther === undefined ? undefined : byOther + Object.keys(MATCH).length;
}

/** What a list says of a thing that only its other name was found by, to show why it is listed. */
export function otherNameFound(
	typed: string,
	{ name, otherName }: Omit<Findable, 'id'>,
): string | undefined {
	const wanted = folded(typed.trim());
	if (wanted.length === 0 || !otherName || matchOf(folded(name), wanted) !== undefined)
		return undefined;
	if (matchOf(folded(otherName.name), wanted) === undefined) return undefined;
	return `${otherName.label} ${otherName.name}`;
}

/**
 * The names that hold what was typed, the best answers first and then by name: none for
 * nothing typed. At most `most` are given.
 */
export function findNames<T extends Findable>(
	typed: string,
	among: readonly T[],
	most = MOST_FOUND,
): T[] {
	const wanted = folded(typed.trim());
	if (wanted.length === 0) return [];
	return among
		.flatMap((each) => {
			const match = answerOf(each, wanted);
			return match === undefined ? [] : [{ each, match }];
		})
		.sort(
			(a, b) =>
				a.match - b.match ||
				byText(a.each.name, b.each.name) ||
				(a.each.id < b.each.id ? -1 : a.each.id > b.each.id ? 1 : 0),
		)
		.slice(0, most)
		.map(({ each }) => each);
}

/**
 * Whether a thing answers what was typed, as a list being narrowed asks it: by its name, as a search
 * finds one, by its other name, or by a word of what it is, from its start ("vil" for the villages).
 * Nothing typed leaves everything.
 */
export function answers(typed: string, name: string, kind: string, otherName?: OtherName): boolean {
	const wanted = folded(typed.trim());
	if (wanted.length === 0) return true;
	if (matchOf(folded(name), wanted) !== undefined) return true;
	if (otherName && matchOf(folded(otherName.name), wanted) !== undefined) return true;
	const match = matchOf(folded(kind), wanted);
	return match !== undefined && match !== MATCH.inside;
}
