// History with several people in one world, against the local Supabase and the realtime Worker,
// so on demand only: `ACCOUNTS=1 pnpm --filter web test:e2e history`.
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { addMember, freshEmail, makeNamedAccount, signIn } from '../../../lib/testing/accounts';
import { makeWorld } from '../../../lib/testing/new-world';

const STROKE_STEPS = 20;
const STROKE_RADIUS_PX = 50;
/** How far apart, across the canvas, each person draws: no stroke meets another's. */
const APART_PX = 130;
const WORLD_PATH = /\/w\/([0-9a-f-]+)$/;
const OWNER = 'Ada Lane';
const EDITORS = ['Bob Stone', 'Cyd Marsh', 'Dee Holt'] as const;

test.skip(!process.env.ACCOUNTS, 'needs a local Supabase and the realtime Worker');

const canvasOf = (page: Page) => page.getByRole('application', { name: 'Map canvas' });
const historyButton = (page: Page) => page.getByRole('button', { name: 'History', exact: true });
const historyOf = (page: Page) => page.getByRole('complementary', { name: 'History' });
const changesOf = (page: Page) => historyOf(page).getByRole('list', { name: 'Changes' });

/** Draws a loop of land, a number of places to the right of the canvas's middle. */
async function drawLoop(page: Page, place: number) {
	const box = await canvasOf(page).boundingBox();
	if (!box) throw new Error('canvas not visible');
	const [cx, cy] = [box.x + box.width / 2 + (place - 1.5) * APART_PX, box.y + box.height / 2];
	await page.mouse.move(cx + STROKE_RADIUS_PX, cy);
	await page.mouse.down();
	for (let i = 1; i <= STROKE_STEPS; i++) {
		const angle = (i / STROKE_STEPS) * Math.PI * 2;
		await page.mouse.move(
			cx + Math.cos(angle) * STROKE_RADIUS_PX,
			cy + Math.sin(angle) * STROKE_RADIUS_PX,
		);
	}
	await page.mouse.up();
}

async function strokes(page: Page, count: number) {
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', String(count));
}

test('says who did what among four people in a world, and one person’s history leaves the others’ work', async ({
	browser,
	page: ada,
}) => {
	test.slow();
	const ownerEmail = freshEmail('history-owner');
	await makeNamedAccount(ownerEmail, OWNER);
	await signIn(ada, ownerEmail);
	await makeWorld(ada);
	await expect(ada).toHaveURL(WORLD_PATH);
	const worldId = WORLD_PATH.exec(ada.url())?.[1] ?? '';
	await drawLoop(ada, 0);
	await strokes(ada, 1);
	await expect(ada.locator('[data-save-state]')).toHaveText('Saved');

	const contexts: BrowserContext[] = [];
	const others: Page[] = [];
	for (const name of EDITORS) {
		const email = freshEmail('history-editor');
		await makeNamedAccount(email, name);
		await addMember(worldId, email, 'editor');
		const context = await browser.newContext();
		contexts.push(context);
		const page = await context.newPage();
		await signIn(page, email, `/w/${worldId}`);
		await strokes(page, 1);
		others.push(page);
	}
	const [bob, cyd, dee] = others as [Page, Page, Page];
	const everyone = [ada, bob, cyd, dee];

	// Each of the others makes a change of their own while all four are in the world.
	await drawLoop(bob, 1);
	for (const page of everyone) await strokes(page, 2);
	await cyd.getByRole('button', { name: 'Style settings', exact: true }).click();
	await cyd
		.getByRole('region', { name: 'Style settings', exact: true })
		.getByRole('switch', { name: 'Frame' })
		.click();
	await drawLoop(dee, 2);
	for (const page of everyone) await strokes(page, 3);

	// The owner's history lists her own step to go to, and each of theirs by name.
	await historyButton(ada).click();
	await expect(changesOf(ada).getByRole('button')).toHaveText([/Opened/, /Painted land/]);
	await expect(changesOf(ada)).toContainText('Bob Stone: Painted land');
	await expect(changesOf(ada)).toContainText('Cyd Marsh: Decorations: Frame');
	await expect(changesOf(ada)).toContainText('Dee Holt: Painted land');

	// The room kept the world as it stood before each of the others began: what she can restore to.
	const versions = historyOf(ada).getByRole('list', { name: 'Versions' });
	for (const name of EDITORS) {
		await expect(
			versions.getByRole('button', { name: new RegExp(`Before ${name}’s edits`) }),
		).toBeVisible();
	}

	// She undoes her stroke and draws another: the first stays as a branch, and theirs are untouched.
	await ada.keyboard.press('ControlOrMeta+z');
	for (const page of everyone) await strokes(page, 2);
	await drawLoop(ada, 3);
	for (const page of everyone) await strokes(page, 3);
	const hers = changesOf(ada).getByRole('button');
	await expect(hers).toHaveText([/Opened/, /Painted land/, /Painted land/]);
	await hers.nth(1).click();
	await expect(hers.nth(1)).toHaveAttribute('aria-current', 'step');
	for (const page of everyone) await strokes(page, 3);
	await hers.nth(0).click();
	// Back at the start of her session, with none of her strokes: Bob's and Dee's remain.
	for (const page of everyone) await strokes(page, 2);
	await expect(
		cyd
			.getByRole('region', { name: 'Style settings', exact: true })
			.getByRole('switch', { name: 'Frame' }),
	).toBeChecked();

	// Another person's history says what she did, by her name, and offers no way back on it.
	await historyButton(bob).click();
	await expect(changesOf(bob).getByRole('button')).toHaveText([/Opened/, /Painted land/]);
	// An undo only removes, which the document tells no writer of: the room says who sent it.
	await expect(changesOf(bob)).toContainText('Ada Lane: Removed a stroke');
	await expect(changesOf(bob)).toContainText('Dee Holt: Painted land');
	// His own undo takes back his stroke alone.
	await bob.keyboard.press('ControlOrMeta+z');
	for (const page of everyone) await strokes(page, 1);

	for (const context of contexts) await context.close();
});
