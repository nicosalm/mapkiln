// The word check on a listed world (PLAN D130): which of its names hold a word the gallery
// should not show. The words, and how they are told apart from innocent ones, are a maintained
// package's (`obscenity`), not a list kept here. A name it finds is put to staff to judge and
// changes nothing by itself: an invented place name can hold such a word by chance.
import { englishDataset, englishRecommendedTransformers, RegExpMatcher } from 'obscenity';
import { z } from 'zod';
import type { Supabase } from '../supabase/types';

/** The most names a check reports, and the most of a name it quotes: enough for staff to judge a world by. */
export const FLAGGED_NAMES_MAX = 10;
export const FLAGGED_NAME_MAX_LENGTH = 40;
/** The most names a world is read for, and the most of each: far past what a map holds. */
const NAMES_MAX = 5_000;
const NAME_MAX_LENGTH = 500;

const NamesSchema = z.array(z.string().max(NAME_MAX_LENGTH)).max(NAMES_MAX);

let matcher: RegExpMatcher | undefined;

/** The names among these that hold a word the check knows, each once, as they are written. */
export function flaggedNames(names: readonly string[]): string[] {
	matcher ??= new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });
	const found = new Set<string>();
	for (const name of names) {
		if (found.size >= FLAGGED_NAMES_MAX) break;
		const trimmed = name.trim();
		if (trimmed && matcher.hasMatch(trimmed)) found.add(trimmed.slice(0, FLAGGED_NAME_MAX_LENGTH));
	}
	return [...found];
}

/** The names a card was sent with, as the form carries them; none where they cannot be read. */
export function namesSent(field: FormDataEntryValue | null): string[] {
	if (typeof field !== 'string') return [];
	try {
		const parsed = NamesSchema.safeParse(JSON.parse(field));
		return parsed.success ? parsed.data : [];
	} catch {
		return [];
	}
}

/** A flag the check filed: the world, what was found in it, and whether it is the first waiting on the world. */
export interface WordFlag {
	worldName: string;
	names: string[];
	first: boolean;
}

/**
 * Reads a listed world for words the gallery should not show: the names on its map, and its
 * name and description as the gallery shows them. What is found is flagged for staff with the
 * token of the card being drawn. Nothing for a world not listed, one with nothing found, or
 * names flagged before.
 */
export async function checkListedWorld(
	supabase: Supabase,
	{ worldId, token, names }: { worldId: string; token: string; names: readonly string[] },
): Promise<WordFlag | undefined> {
	const { data: cards } = await supabase.rpc('gallery_card', { p_world_id: worldId });
	const listed = (cards as { name: string; description: string | null }[] | null)?.[0];
	if (!listed) return undefined;
	const found = flaggedNames([listed.name, listed.description ?? '', ...names]);
	if (found.length === 0) return undefined;
	const { data, error } = await supabase.rpc('flag_for_words', { p_token: token, p_names: found });
	const [filed] = (data as { world_name: string; first: boolean }[] | null) ?? [];
	if (error || !filed) return undefined;
	return { worldName: filed.world_name, names: found, first: filed.first };
}
