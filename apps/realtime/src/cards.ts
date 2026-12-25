// A public world's card (PLAN D101), drawn when Postgres asks for it with a token: Browser Run
// opens the app's render page with that token, and the page draws the card from the world's
// document and keeps it through the app. The page says how that went in `data-card`.
import puppeteer from '@cloudflare/puppeteer';
import { reportFailure } from './error-reports';

/** How long the page may take to open the world, draw it and keep its card. */
export const CARD_DRAW_TIMEOUT_MS = 90_000;
const RENDER_PATH = '/render/card';
const VIEW_KEY = 'view';
/** The page once it is done, one way or the other. */
const SETTLED = 'main[data-card="kept"], main[data-card="failed"]';
const KEPT = 'kept';

const ERROR = 'error';

/** A card Postgres asked a world's room for, and how many times it has been tried. */
export interface AskedCard {
	worldId: string;
	token: string;
	tries: number;
}
/** How often a browser is asked for before the card is left for Postgres to ask for again, some minutes on. */
export const CARD_TRIES = 3;
/** Long enough for browsers started at once, of which Cloudflare allows a few a second, to be apart. */
export const CARD_RETRY_MS = 30_000;

/** No browser could be had to draw a card with, as where too many start at once: one soon after may be. */
export class NoBrowser extends Error {}

/**
 * Tries a card asked for once; the card to try again where no browser could be had for it. A page
 * that could not draw it is not asked again at once: it would mostly fail as it did.
 */
export async function tryCard(
	env: Env,
	card: AskedCard,
	draw: typeof drawCard = drawCard,
): Promise<AskedCard | undefined> {
	const tries = card.tries + 1;
	try {
		await draw(env, card.worldId, card.token);
	} catch (error) {
		console.error('drawing a card failed', card.worldId, error);
		if (error instanceof NoBrowser && tries < CARD_TRIES) return { ...card, tries };
		await reportFailure(env, error, 'drawing a card');
	}
	return undefined;
}

/**
 * Draws the card a token asks for; true once the page has kept it. Where it was not, what the
 * page said of its errors goes to the Worker's log.
 */
export async function drawCard(env: Env, worldId: string, token: string): Promise<boolean> {
	const browser = await puppeteer.launch(env.BROWSER).catch((cause: unknown) => {
		throw new NoBrowser('No browser to draw a card with', { cause });
	});
	const said: string[] = [];
	try {
		const page = await browser.newPage();
		page.on('console', (message) => {
			if (message.type() === ERROR) said.push(message.text());
		});
		page.on('pageerror', (error) => said.push(String(error)));
		const hash = new URLSearchParams({ [VIEW_KEY]: token });
		await page.goto(`${env.APP_URL}${RENDER_PATH}/${worldId}#${hash}`, {
			timeout: CARD_DRAW_TIMEOUT_MS,
		});
		const settled = await page.waitForSelector(SETTLED, { timeout: CARD_DRAW_TIMEOUT_MS });
		const kept = (await settled?.evaluate((main) => main.getAttribute('data-card'))) === KEPT;
		if (!kept) console.error('the render page kept no card', worldId, said);
		return kept;
	} finally {
		await browser.close();
	}
}
