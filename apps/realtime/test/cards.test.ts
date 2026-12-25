import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type AskedCard, CARD_TRIES, drawCard, NoBrowser, tryCard } from '../src/cards';

const browser = vi.hoisted(() => ({ launch: vi.fn() }));
vi.mock('@cloudflare/puppeteer', () => ({ default: browser }));

const env = {} as Env;
const asked = (): AskedCard => ({ worldId: randomUUID(), token: 'token', tries: 0 });

/** How often a card is tried from when it is asked for until it is left. */
async function triesOf(draw: typeof drawCard): Promise<number> {
	const tried = vi.fn(draw);
	let card: AskedCard | undefined = asked();
	while (card) card = await tryCard(env, card, tried);
	return tried.mock.calls.length;
}

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

it('is done with a card once it has been drawn, or the page says that it cannot be', async () => {
	expect(await triesOf(async () => true)).toBe(1);
	expect(await triesOf(async () => false)).toBe(1);
	expect(await triesOf(() => Promise.reject(new Error('the page never finished')))).toBe(1);
});

it('asks for a browser again where none could be had, a few times and no more', async () => {
	browser.launch.mockRejectedValue(new Error('429: too many browsers'));
	await expect(drawCard(env, randomUUID(), 'token')).rejects.toBeInstanceOf(NoBrowser);
	expect(await triesOf(drawCard)).toBe(CARD_TRIES);
});
