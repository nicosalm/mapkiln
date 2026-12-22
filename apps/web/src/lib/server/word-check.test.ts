import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { CARD } from '../worlds/cards';
import {
	checkListedWorld,
	FLAGGED_NAME_MAX_LENGTH,
	FLAGGED_NAMES_MAX,
	flaggedNames,
	namesSent,
} from './word-check';

const WORLD = '00000000-0000-4000-8000-000000000001';
const TOKEN = 'card-token';
/** A word the check knows, in a name it would stand out in. */
const FOUL = 'Fuckmoor';

/** Postgres as the card's route finds it: whether the world is listed, and what filing a flag answers. */
function postgres(listed: { name: string; description: string | null } | undefined, first = true) {
	const filed: { p_token: string; p_names: string[] }[] = [];
	const rpc = async (name: string, args: { p_token: string; p_names: string[] }) => {
		if (name === 'gallery_card') return { data: listed ? [listed] : [], error: null };
		if (name === 'flag_for_words') {
			filed.push(args);
			return { data: [{ world_name: listed?.name, first }], error: null };
		}
		return { data: null, error: { message: `unexpected ${name}` } };
	};
	return { client: { rpc } as unknown as SupabaseClient, filed };
}

describe('the names the word check finds', () => {
	it('finds a name that holds a word it knows, as it is written, and passes ordinary names', () => {
		expect(flaggedNames(['Aldmark', FOUL, 'Holt', 'River Anduin', '  '])).toEqual([FOUL]);
		expect(flaggedNames(['Aldmark', 'Holt', 'The Western Kingdoms'])).toEqual([]);
	});

	it('passes names that only hold such a word by spelling, where the package knows them', () => {
		expect(
			flaggedNames(['Scunthorpe', 'Assassin’s Rest', 'Cockburn', 'Sussex', 'Grassmere']),
		).toEqual([]);
	});

	it('reports each name once, a set number at most, each cut to length', () => {
		const many = Array.from({ length: FLAGGED_NAMES_MAX + 5 }, (_, n) => `${FOUL} ${n}`);
		expect(flaggedNames([FOUL, FOUL, ...many])).toHaveLength(FLAGGED_NAMES_MAX);
		const [long] = flaggedNames([`${FOUL} ${'x'.repeat(FLAGGED_NAME_MAX_LENGTH)}`]);
		expect(long).toHaveLength(FLAGGED_NAME_MAX_LENGTH);
	});

	// Regression: a long description was quoted by its opening words, which showed staff nothing wrong.
	it('quotes the part of a long text around each word it finds', () => {
		const quiet = 'A quiet coast of fishing villages and old mills. '.repeat(3);
		const quotes = flaggedNames([`${quiet}${FOUL}. ${quiet}Shitford. ${quiet}`]);
		expect(quotes).toHaveLength(2);
		expect(quotes[0]).toContain(FOUL);
		expect(quotes[1]).toContain('Shitford');
		for (const quote of quotes) expect(quote.length).toBeLessThanOrEqual(FLAGGED_NAME_MAX_LENGTH);
	});
});

describe('the names a card is sent with', () => {
	it('are read from the form’s list, and are none where it is no list of names', () => {
		expect(namesSent(JSON.stringify(['Aldmark', 'Holt']))).toEqual(['Aldmark', 'Holt']);
		expect(namesSent('not json')).toEqual([]);
		expect(namesSent(JSON.stringify({ name: 'Aldmark' }))).toEqual([]);
		expect(namesSent(JSON.stringify(['Aldmark', 7]))).toEqual([]);
		expect(namesSent(null)).toEqual([]);
	});

	it('are none where the list weighs more than a card may send', () => {
		const name = 'x'.repeat(100);
		const many = Array.from({ length: CARD.namesMaxBytes / name.length }, () => name);
		expect(namesSent(JSON.stringify(many))).toEqual([]);
	});
});

describe('the word check on a listed world', () => {
	it('flags the names found on the map with the card’s token, and says whether it is the world’s first flag', async () => {
		const { client, filed } = postgres({ name: 'Holt', description: null });
		const flag = await checkListedWorld(client, {
			worldId: WORLD,
			token: TOKEN,
			names: ['Aldmark', FOUL],
		});
		expect(flag).toEqual({ worldName: 'Holt', names: [FOUL], first: true });
		expect(filed).toEqual([{ p_token: TOKEN, p_names: [FOUL] }]);
	});

	it('reads the world’s name and description as the gallery shows them, too', async () => {
		const { client, filed } = postgres({ name: 'Holt', description: `A land of ${FOUL}` });
		await checkListedWorld(client, { worldId: WORLD, token: TOKEN, names: ['Aldmark'] });
		expect(filed[0]?.p_names).toEqual([`A land of ${FOUL}`]);
	});

	it('files nothing for a world with nothing found, or one that is not listed', async () => {
		const clean = postgres({ name: 'Holt', description: 'A quiet coast.' });
		expect(
			await checkListedWorld(clean.client, { worldId: WORLD, token: TOKEN, names: ['Aldmark'] }),
		).toBeUndefined();
		expect(clean.filed).toEqual([]);
		const unlisted = postgres(undefined);
		expect(
			await checkListedWorld(unlisted.client, { worldId: WORLD, token: TOKEN, names: [FOUL] }),
		).toBeUndefined();
		expect(unlisted.filed).toEqual([]);
	});
});
