// Sharing against the local Supabase and the realtime Worker, so on demand only:
// `ACCOUNTS=1 pnpm --filter web test:e2e sharing`. Postgres tells the room of each change through
// pg_net, to http://host.docker.internal:8787 (supabase/seed.sql). M5's exit check is among them:
// a public link opens read-only in a private window.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import {
	codeSentTo,
	displayNameOf,
	freshEmail,
	signIn,
	usernameOf,
} from '../../../lib/testing/accounts';
import { makeWorld } from '../../../lib/testing/new-world';

const STROKE_STEPS = 20;
const STROKE_RADIUS_PX = 120;
const WORLD_PATH = /\/w\/([0-9a-f-]+)$/;

test.skip(!process.env.ACCOUNTS, 'needs a local Supabase and the realtime Worker');

/** Where `wrangler dev` writes the emails the Worker sends, instead of sending them. */
const SENT_EMAILS = new URL('../../../../.wrangler/tmp/email', import.meta.url).pathname;
const MAIL_POLL_MS = 200;
const MAIL_WAIT_MS = 10_000;
const JOIN_LINK = /https?:\/\/\S+\/join#[\w-]+/;

/** The join link in the invite the Worker sent to `address`. */
async function invitedLink(address: string): Promise<string> {
	const deadline = Date.now() + MAIL_WAIT_MS;
	while (Date.now() < deadline) {
		const texts = readdirSync(SENT_EMAILS, { recursive: true, encoding: 'utf8' })
			.map((path) => join(SENT_EMAILS, path))
			.filter((path) => path.includes('email-text') && statSync(path).isFile())
			.map((path) => readFileSync(path, 'utf8'));
		const link = texts.find((text) => text.includes(address))?.match(JOIN_LINK)?.[0];
		if (link) return link;
		await new Promise((resolve) => setTimeout(resolve, MAIL_POLL_MS));
	}
	throw new Error(`No invite reached ${address}`);
}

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

/** An owner's new world with land drawn, and its share dialog open. */
async function sharedWorld(page: Page): Promise<string> {
	await signIn(page, freshEmail('owner'));
	await page.goto('/worlds');
	await makeWorld(page);
	await expect(page).toHaveURL(WORLD_PATH);
	await drawLoop(page);
	await expect(canvasOf(page)).toHaveAttribute('data-op-count', '1');
	await expect(page.locator('[data-save-state]')).toHaveText('Saved');
	await page.getByRole('button', { name: 'Share' }).click();
	await expect(page.getByRole('dialog')).toBeVisible();
	return WORLD_PATH.exec(page.url())?.[1] ?? '';
}

test('an invite link brings someone in through signing in; making them a viewer and removing them applies at once', async ({
	page,
	browser,
}) => {
	const worldId = await sharedWorld(page);
	const inviteLink = await page.getByLabel('Invite link').inputValue();
	expect(inviteLink).toMatch(/\/join#/);

	const invitee = await (await browser.newContext()).newPage();
	const email = freshEmail('invitee');
	await invitee.goto(inviteLink);
	// The page shows the world and the sender before sign-in.
	await expect(invitee.getByRole('heading', { name: 'Join “Untitled world”' })).toBeVisible();
	await expect(invitee.getByText('Mapmaker invited you to edit this world.')).toBeVisible();
	await invitee.getByRole('link', { name: 'Sign in to join' }).click();
	await invitee.getByLabel('Email').fill(email);
	await invitee.getByRole('button', { name: 'Email me a code' }).click();
	await invitee.getByLabel('Code').fill(await codeSentTo(email));
	await invitee.getByRole('button', { name: 'Sign in' }).click();
	// Accounts created by email have no name of their own yet, so the page asks for one.
	await invitee.getByLabel('Display name').fill('Bo Reyes');
	await invitee.getByRole('button', { name: 'Continue' }).click();
	await expect(invitee).toHaveURL(new RegExp(`/w/${worldId}$`));
	await expect(canvasOf(invitee)).toHaveAttribute('data-op-count', '1');
	await expect(invitee.getByRole('radio', { name: /^Terrain/ })).toBeVisible();
	// Listed once, so that it is a world this browser knows, and opens from what it knows.
	await invitee.goto('/worlds');
	await invitee.locator(`a[href="/w/${worldId}"]`).first().click();
	await expect(canvasOf(invitee)).toHaveAttribute('data-op-count', '1');

	await page.getByRole('button', { name: 'Close' }).click();
	await page.getByRole('button', { name: 'Share' }).click();
	const name = `${await displayNameOf(email)} (@${await usernameOf(email)})`;
	const person = page.getByRole('button', { name: `Can edit, change for ${name}` });
	await expect(person).toBeVisible();
	await person.click();
	await page.getByRole('menuitemradio', { name: 'Can view' }).click();
	await expect(
		invitee.getByText('You have view access. Ask the owner for edit access.'),
	).toBeVisible();
	await expect(invitee.getByRole('radio', { name: /^Terrain/ })).toHaveCount(0);

	await page.getByRole('button', { name: `Can view, change for ${name}` }).click();
	await page.getByRole('menuitem', { name: 'Remove from this world' }).click();
	await expect(invitee.getByText(/You can no longer open this world/)).toBeVisible();
	await invitee.reload();
	await expect(invitee.getByText(/not shared with the account you are signed in to/)).toBeVisible();
});

test('an invite link that was reset says so before anyone signs in', async ({ page, browser }) => {
	await sharedWorld(page);
	const link = page.getByLabel('Invite link');
	const old = await link.inputValue();
	await page.getByRole('button', { name: 'Reset link' }).first().click();
	await expect(link).not.toHaveValue(old);
	const visitor = await (await browser.newContext()).newPage();
	await visitor.goto(old);
	await expect(visitor.getByRole('alert')).toHaveText(/This invite link has expired/);
	await expect(visitor.getByRole('link', { name: 'Sign in to join' })).toHaveCount(0);
});

test('a public link opens the world read-only in a private window, and stops when the world is private', async ({
	page,
	browser,
}) => {
	const worldId = await sharedWorld(page);
	await page.getByRole('radio', { name: 'Public link' }).click();
	const link = page.getByLabel('Public link');
	await expect(link).toHaveValue(new RegExp(`/w/${worldId}#view=`));
	const publicLink = await link.inputValue();

	const visitor = await (await browser.newContext()).newPage();
	await visitor.goto(publicLink);
	await expect(canvasOf(visitor)).toHaveAttribute('data-op-count', '1');
	await expect(visitor.getByRole('radio', { name: /^Terrain/ })).toHaveCount(0);
	await expect(visitor.getByRole('button', { name: 'Share' })).toHaveCount(0);
	// A visitor is given the map's pictures, and no copy of the world to make their own.
	await visitor.getByRole('button', { name: 'Export', exact: true }).click();
	await expect(visitor.getByRole('menuitem', { name: 'Export image...' })).toBeVisible();
	await expect(visitor.getByRole('menuitem', { name: 'Export backup' })).toHaveCount(0);
	await visitor.keyboard.press('Escape');
	await expect(visitor.getByRole('link', { name: 'Sign in' })).toBeVisible();
	expect(new URL(visitor.url()).hash).toContain('view=');

	await page.getByRole('radio', { name: 'Private' }).click();
	await expect(visitor.getByText(/You can no longer open this world/)).toBeVisible();
});

test('an email invite joins the address it was sent to, and no one signed in with another', async ({
	page,
	browser,
}) => {
	const worldId = await sharedWorld(page);
	const invitee = freshEmail('invited');
	await page.getByLabel('Email address to invite').fill(invitee);
	await page.getByRole('dialog').getByRole('radio', { name: 'Can view' }).click();
	await page.getByRole('button', { name: 'Invite', exact: true }).click();
	const waiting = page.getByRole('list', { name: 'Invited by email' });
	await expect(waiting.getByText(invitee)).toBeVisible();
	const link = await invitedLink(invitee);

	const stranger = await (await browser.newContext()).newPage();
	await signIn(stranger, freshEmail('stranger'));
	await stranger.goto(link);
	await expect(stranger.getByText('This invite was sent to another email address.')).toBeVisible();

	const guest = await (await browser.newContext()).newPage();
	await guest.goto(link);
	await guest.getByRole('link', { name: 'Sign in to join' }).click();
	await guest.getByLabel('Email').fill(invitee);
	await guest.getByRole('button', { name: 'Email me a code' }).click();
	await guest.getByLabel('Code').fill(await codeSentTo(invitee));
	await guest.getByRole('button', { name: 'Sign in' }).click();
	await expect(guest.getByText('Mapmaker invited you to view this world.')).toBeVisible();
	await guest.getByLabel('Display name').fill('Cy Bell');
	await guest.getByRole('button', { name: 'Continue' }).click();
	await expect(guest).toHaveURL(new RegExp(`/w/${worldId}$`));
	await expect(canvasOf(guest)).toHaveAttribute('data-op-count', '1');
	await expect(guest.getByRole('radio', { name: /^Terrain/ })).toHaveCount(0);

	await page.getByRole('button', { name: 'Close' }).click();
	await page.getByRole('button', { name: 'Share' }).click();
	await expect(
		page
			.getByRole('list', { name: 'Members' })
			.getByText(`@${await usernameOf(invitee)}`, { exact: true }),
	).toBeVisible();
	await expect(page.getByRole('list', { name: 'Invited by email' })).toHaveCount(0);
});

// Regression: the room was joined once Postgres had said what the world is called, one wait after
// the other, though the room asks for itself whether the link opens the world.
test('a visitor joins a world’s room while the world is still being looked up', async ({
	page,
}) => {
	await page.route('**/rest/v1/rpc/public_world', () => {});
	const joined = page.waitForEvent('websocket');
	await page.goto(`/w/${crypto.randomUUID()}`);
	await joined;
});
