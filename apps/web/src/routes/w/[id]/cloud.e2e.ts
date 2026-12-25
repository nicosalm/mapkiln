// Cloud worlds against the local Supabase and the realtime Worker, so on demand only:
// `ACCOUNTS=1 pnpm --filter web test:e2e cloud` (the config starts the Worker). These are M5's
// exit checks: a guest world survives sign-up intact, and two browsers co-edit live while a
// viewer cannot write.
import { readFile } from 'node:fs/promises';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { TRASH_DAYS } from '../../../lib/account/limits';
import {
	addMember,
	addWorld,
	freshEmail,
	makeNamedAccount,
	signIn,
} from '../../../lib/testing/accounts';
import { makeWorld } from '../../../lib/testing/new-world';
import { worldLimitNotice } from '../../../lib/worlds/cloud';
import { PICTURE_FORMAT } from '../../../lib/worlds/picture-format';

const STROKE_STEPS = 20;
const STROKE_RADIUS_PX = 120;
const WORLD_PATH = /\/w\/([0-9a-f-]+)$/;
const HTTP_NO_CONTENT = 204;

test.skip(!process.env.ACCOUNTS, 'needs a local Supabase and the realtime Worker');

const canvasOf = (page: Page) => page.getByRole('application', { name: 'Map canvas' });

async function drawLoop(page: Page) {
	const box = await canvasOf(page).boundingBox();
	if (!box) throw new Error('canvas not visible');
	const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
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

async function newWorld(page: Page): Promise<string> {
	await page.goto('/worlds');
	await makeWorld(page);
	await expect(page).toHaveURL(WORLD_PATH);
	await expect(canvasOf(page).locator('canvas')).toBeVisible();
	return WORLD_PATH.exec(page.url())?.[1] ?? '';
}

const saveStatus = (page: Page) => page.locator('[data-save-state]');

/** The editor's name in the co-editing test, which the owner sees beside the editor's avatar. */
const EDITOR_NAME = 'Eda Marsh';

async function signedInPage(browser: Browser, email: string): Promise<Page> {
	const page = await (await browser.newContext()).newPage();
	await signIn(page, email);
	return page;
}

test('a guest world survives sign-up intact, and opens from the account in another browser', async ({
	page,
	browser,
}) => {
	const worldId = await newWorld(page);
	await drawLoop(page);
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', '1');
	await expect(saveStatus(page)).toHaveText('Saved in this browser');

	const email = freshEmail('claim');
	await signIn(page, email);
	const yours = page.getByRole('region', { name: 'Yours' });
	await expect(yours.getByRole('link', { name: /Untitled world/ })).toBeVisible();
	await expect(page.getByText(/left\.$/)).toHaveCount(0);

	await page.goto(`/w/${worldId}`);
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', '1');
	await expect(saveStatus(page)).toHaveText('Saved');

	const elsewhere = await signedInPage(browser, email);
	await elsewhere.goto(`/w/${worldId}`);
	await expect(canvasOf(elsewhere)).toHaveAttribute('data-op-count', '1');
});

// Regression: the editor kept the world open as a guest's after its claim, so it still read
// "Saved in this browser" and had no Share until it was opened again from Your worlds.
test('a guest who signs in from the editor goes on in the same world, saved to the account and theirs to share', async ({
	page,
	browser,
}) => {
	const worldId = await newWorld(page);
	await drawLoop(page);
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', '1');
	await expect(saveStatus(page)).toHaveText('Saved in this browser');

	const email = freshEmail('claim-open');
	await signIn(page, email, `/w/${worldId}`);
	await expect(page).toHaveURL(new RegExp(`/w/${worldId}$`));
	await expect(saveStatus(page)).toHaveText('Saved');
	await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'History', exact: true })).toBeEnabled();

	await drawLoop(page);
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', '2');
	await expect(saveStatus(page)).toHaveText('Saved');
	const elsewhere = await signedInPage(browser, email);
	await elsewhere.goto(`/w/${worldId}`);
	await expect(canvasOf(elsewhere)).toHaveAttribute('data-op-count', '2');
});

// Regression: the copy kept here waited for the profile and the list of worlds to be read, one
// after the other, and did not open at all where they could not be.
test('one’s own world opens from the copy in this browser while the database cannot be reached', async ({
	page,
}) => {
	await signIn(page, freshEmail('reopens'));
	const worldId = await newWorld(page);
	await drawLoop(page);
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', '1');
	await expect(saveStatus(page)).toHaveText('Saved');
	await page.goto('/worlds');
	await expect(page.locator(`a[href="/w/${worldId}"]`).first()).toBeVisible();
	await page.route('**/rest/v1/**', (route) => route.abort());
	await page.goto(`/w/${worldId}`);
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', '1');
	await expect(canvasOf(page).locator('canvas')).toBeVisible();
});

test('two browsers co-edit live, each seeing the other, and a viewer cannot write', async ({
	page,
	browser,
}) => {
	const [ownerEmail, editorEmail, viewerEmail] = ['owner', 'editor', 'viewer'].map(freshEmail);
	await makeNamedAccount(editorEmail as string, EDITOR_NAME);
	await signIn(page, ownerEmail as string);
	const worldId = await newWorld(page);
	await drawLoop(page);
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', '1');
	await expect(saveStatus(page)).toHaveText('Saved');

	const editor = await signedInPage(browser, editorEmail as string);
	const viewer = await signedInPage(browser, viewerEmail as string);
	await addMember(worldId, editorEmail as string, 'editor');
	await addMember(worldId, viewerEmail as string, 'viewer');

	await editor.goto(`/w/${worldId}`);
	await expect(canvasOf(editor)).toHaveAttribute('data-op-count', '1');
	await expect(
		page.getByRole('list', { name: 'Members' }).getByRole('img', { name: EDITOR_NAME }),
	).toBeVisible();

	await drawLoop(editor);
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', '2');
	await expect(saveStatus(editor)).toHaveText('Saved');

	await viewer.goto(`/w/${worldId}`);
	await expect(canvasOf(viewer)).toHaveAttribute('data-op-count', '2');
	await expect(
		viewer.getByText('You have view access. Ask the owner for edit access.'),
	).toBeVisible();
	await expect(viewer.getByRole('radio', { name: /^Terrain/ })).toHaveCount(0);
	await viewer.keyboard.press('Digit1');
	await drawLoop(viewer);
	await expect(canvasOf(viewer)).toHaveAttribute('data-op-count', '2');
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', '2');
});

test('an account exports its worlds, then deletes them and itself, and its email starts afresh', async ({
	page,
}) => {
	const email = freshEmail('leaving');
	await signIn(page, email);
	const worldId = await newWorld(page);
	await drawLoop(page);
	await expect(saveStatus(page)).toHaveText('Saved');

	await page.goto('/account');
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Export', exact: true }).click();
	const archive = unzipSync(await readFile(await (await download).path()));
	expect(Object.keys(archive).sort()).toEqual(['Untitled world.world', 'account.json']);

	await page.getByRole('button', { name: 'Delete account' }).click();
	const dialog = page.getByRole('alertdialog', { name: 'Delete your account?' });
	await dialog.getByRole('button', { name: 'Delete account' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();

	await signIn(page, email);
	await expect(page.getByText('No worlds yet')).toBeVisible();
	await page.goto(`/w/${worldId}`);
	await expect(page.getByText('You can’t open this world.')).toBeVisible();
});

test('the picture drawn of a world goes with it to the owner’s worlds page in another browser', async ({
	page,
	browser,
}) => {
	const email = freshEmail('thumbnail');
	await signIn(page, email);
	await newWorld(page);
	await drawLoop(page);
	await expect(saveStatus(page)).toHaveText('Saved');
	const sent = page.waitForResponse(
		(response) => response.url().endsWith('/thumbnail') && response.request().method() === 'PUT',
	);
	await page.goto('/worlds');
	expect((await sent).status()).toBe(HTTP_NO_CONTENT);

	const elsewhere = await signedInPage(browser, email);
	const card = elsewhere.getByRole('region', { name: 'Yours' }).locator('img[src*="/thumbnail/"]');
	await expect(card).toHaveCount(1);
	await expect
		.poll(() => card.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth))
		.toBe(PICTURE_FORMAT.widthPx);
});

// Regression: Your worlds draws the list it kept from before (PLAN D124), and the trash opened
// from its address went back to one's worlds at once where that list held nothing in the trash.
test('the trash opened from its address goes by the worlds listed anew, not the list kept from before', async ({
	page,
}) => {
	await signIn(page, freshEmail('kept-trash'));
	await newWorld(page);
	await page.goto('/worlds');
	const yours = page.getByRole('region', { name: 'Yours' });
	await yours.getByRole('button', { name: 'Options for Untitled world' }).click();
	await page.getByRole('menuitem', { name: 'Move to trash' }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'Move to trash' }).click();
	await expect(yours.getByText('No worlds yet')).toBeVisible();
	// The list this browser keeps, as it stood before the world went to the trash.
	await page.evaluate(() => {
		const key = 'mapkiln:account:worlds';
		const kept = JSON.parse(localStorage.getItem(key) ?? 'null');
		kept.worlds = [];
		localStorage.setItem(key, JSON.stringify(kept));
	});
	await page.goto('/worlds?view=trash');
	await expect(page.getByRole('region', { name: 'Trash' }).getByRole('listitem')).toContainText(
		'Untitled world',
	);
	await expect(page).toHaveURL(/\/worlds\?view=trash$/);
});

test('a world moved to the trash says when it is deleted, Restore brings it back, and Delete permanently deletes it', async ({
	page,
}) => {
	await signIn(page, freshEmail('trash'));
	await newWorld(page);
	await page.goto('/worlds');
	const yours = page.getByRole('region', { name: 'Yours' });
	await yours.getByRole('button', { name: 'Options for Untitled world' }).click();
	await page.getByRole('menuitem', { name: 'Move to trash' }).click();
	const dialog = page.getByRole('alertdialog');
	await expect(dialog).toContainText(`You can restore it for ${TRASH_DAYS} days`);
	await dialog.getByRole('button', { name: 'Move to trash' }).click();
	await expect(yours.getByText('No worlds yet')).toBeVisible();

	// The trash is a view of the page with an address of its own, reached from the head while it holds anything.
	const toTrash = page
		.getByRole('navigation', { name: 'Views' })
		.getByRole('link', { name: 'Trash 1 world' });
	await toTrash.click();
	await expect(page).toHaveURL(/\/worlds\?view=trash$/);
	const trash = page.getByRole('region', { name: 'Trash' });
	await expect(trash.getByRole('listitem')).toContainText(
		/Untitled world.*will be deleted permanently after /,
	);
	// Its last world restored, the trash has no view: the page is back at one's worlds.
	await trash.getByRole('button', { name: 'Restore' }).click();
	await expect(page).toHaveURL(/\/worlds$/);
	await expect(yours.getByRole('link', { name: /Untitled world/ })).toBeVisible();
	await expect(toTrash).toHaveCount(0);

	await yours.getByRole('button', { name: 'Options for Untitled world' }).click();
	await page.getByRole('menuitem', { name: 'Move to trash' }).click();
	await dialog.getByRole('button', { name: 'Move to trash' }).click();
	await toTrash.click();
	await trash.getByRole('button', { name: 'Delete permanently' }).click();
	await expect(dialog).toContainText('This cannot be undone.');
	await dialog.getByRole('button', { name: 'Delete permanently' }).click();
	await expect(page).toHaveURL(/\/worlds$/);
	await expect(yours.getByText('No worlds yet')).toBeVisible();
});

test('a free account makes cloud worlds up to its limit, shown and said, and one moved to the trash makes room', async ({
	page,
}) => {
	const email = freshEmail('limit');
	await signIn(page, email);
	for (const name of ['Aldmere', 'Brannock', 'Caldmoor']) await addWorld(email, name);
	await page.reload();
	const yours = page.getByRole('region', { name: 'Yours' });
	await expect(yours.getByText('3 of 3 cloud worlds')).toBeVisible();
	const head = page.getByRole('main').locator('header');
	const make = head.getByRole('button', { name: 'New world' });
	await expect(make).toHaveAttribute('aria-disabled', 'true');
	await expect(head.getByRole('button', { name: 'Import' })).toHaveAttribute(
		'aria-disabled',
		'true',
	);
	await make.hover();
	await expect(
		page.locator('[data-slot="tooltip-content"]').filter({ hasText: worldLimitNotice().title }),
	).toBeVisible();
	// Playwright clicks nothing aria-disabled: the button's own click, as a person's would land.
	await make.evaluate((button: HTMLElement) => button.click());
	await expect(page).toHaveURL(/\/worlds$/);

	await yours.getByRole('button', { name: 'Options for Caldmoor' }).click();
	await page.getByRole('menuitem', { name: 'Move to trash' }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'Move to trash' }).click();
	await expect(yours.getByText('2 of 3 cloud worlds')).toBeVisible();
	// The page stays at one's worlds, and its head gains the way to the trash, with its count.
	await expect(head.getByRole('link', { name: 'Trash 1 world' })).toBeVisible();
	await expect(page).toHaveURL(/\/worlds$/);
	await expect(make).not.toHaveAttribute('aria-disabled');
	await makeWorld(page);
	await expect(page).toHaveURL(WORLD_PATH);
});

test('someone signed out who opens a cloud world is offered to sign in, and comes back to it', async ({
	page,
	browser,
}) => {
	const email = freshEmail('returning');
	await signIn(page, email);
	const worldId = await newWorld(page);
	await expect(saveStatus(page)).toHaveText('Saved');

	const elsewhere = await (await browser.newContext()).newPage();
	await elsewhere.goto(`/w/${worldId}`);
	await expect(elsewhere.getByText('This world isn’t in this browser.')).toBeVisible();
	const next = encodeURIComponent(`/w/${worldId}`);
	await expect(elsewhere.getByRole('main').getByRole('link', { name: 'Sign in' })).toHaveAttribute(
		'href',
		`/sign-in?next=${next}`,
	);
	await signIn(elsewhere, email, `/w/${worldId}`);
	await expect(canvasOf(elsewhere).locator('canvas')).toBeVisible();
});
