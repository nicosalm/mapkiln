// Finding a name by typing part of it. Letters are compared without case or accents, so "ash"
// finds "Ashbury" and "Ålesund" is found by "ale"; a name the typed letters begin is listed
// before one where they begin a later word, and that before one they only stand inside.

/** How many names a search lists at the most. */
export const MOST_FOUND = 8;

/** Something on the map a name can be found for. */
export interface Findable {
	id: string;
	name: string;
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
			const match = matchOf(folded(each.name), wanted);
			return match === undefined ? [] : [{ each, match }];
		})
		.sort(
			(a, b) =>
				a.match - b.match ||
				a.each.name.localeCompare(b.each.name, undefined, { sensitivity: 'base' }) ||
				(a.each.id < b.each.id ? -1 : a.each.id > b.each.id ? 1 : 0),
		)
		.slice(0, most)
		.map(({ each }) => each);
}
