// A public world's card (PLAN D101), drawn when Postgres asks for it with a token: Browser Run
// opens the app's render page with that token, and the page draws the card from the world's
// document and keeps it through the app. The page says how that went in `data-card`.
import puppeteer from '@cloudflare/puppeteer';

/** How long the page may take to open the world, draw it and keep its card. */
export const CARD_DRAW_TIMEOUT_MS = 90_000;
const RENDER_PATH = '/render/card';
const VIEW_KEY = 'view';
/** The page once it is done, one way or the other. */
const SETTLED = 'main[data-card="kept"], main[data-card="failed"]';
const KEPT = 'kept';

const ERROR = 'error';

/**
 * Draws the card a token asks for; true once the page has kept it. Where it was not, what the
 * page said of its errors goes to the Worker's log.
 */
export async function drawCard(env: Env, worldId: string, token: string): Promise<boolean> {
	const browser = await puppeteer.launch(env.BROWSER);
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
