// The admin area (PLAN D43–D47). A visitor finds none. Against the local Supabase, on demand
// (`ACCOUNTS=1 pnpm --filter web test:e2e admin`): an account the config does not name finds none
// either, and the tests' admin, made afresh under the id ADMIN_USER_IDS names, is asked for
// two-factor, then grants and ends tiers, acts on accounts, their profiles and worlds, reviews flags
// and makes and deletes grant codes, each request kept in the audit log before it ran.
import { expect, type Locator, type Page, test } from '@playwright/test';
import {
	addWorld,
	adminConfigured,
	ageAccount,
	auditedBy,
	authenticatorCode,
	codeSentTo,
	E2E_ADMIN_ID,
	entitlementRowsOf,
	freshEmail,
	makeAccount,
	makeNamedAccount,
	remakeAccount,
	setProfileText,
	signIn,
	trashWorld,
	userIdOf,
	worldRow,
} from '../../../lib/testing/accounts';
import { makeWorld } from '../../../lib/testing/new-world';

const HTTP = { forbidden: 403, notFound: 404 } as const;
const WORLD_PATH = /\/w\/([0-9a-f-]+)$/;

// The admin tests make the same admin account afresh, so they run one after another.
test.describe.configure({ mode: 'serial' });

/** What a list of facts says beside one of its terms. */
const factOf = (facts: Locator, term: string) =>
	facts.locator('dt', { hasText: term }).locator('xpath=following-sibling::dd[1]');

/** One look for a dialog a press should have opened, before the press is made again. */
const DIALOG_LOOK_MS = 2_000;

/**
 * Runs an action that asks why first: its button, then its dialog's reason and submit button.
 * The area is drawn on the server, and a button answers only once its page has woken in the
 * browser: a press that came too soon opens nothing, and is made again.
 */
async function actWithReason(
	page: Page,
	row: Locator,
	button: string,
	reason: string,
	/** Fills in what else its dialog asks for. */
	extra?: () => Promise<void>,
) {
	const dialog = page.getByRole('dialog');
	await expect(async () => {
		await row.getByRole('button', { name: button, exact: true }).click();
		await expect(dialog).toBeVisible({ timeout: DIALOG_LOOK_MS });
	}).toPass();
	await extra?.();
	await dialog.getByLabel('Reason').fill(reason);
	await dialog.getByRole('button', { name: button, exact: true }).click();
}

async function turnOnTwoFactor(page: Page) {
	await page.goto('/account');
	await page.getByRole('button', { name: 'Turn on' }).click();
	const key = await page.getByLabel('Key', { exact: true }).inputValue();
	await page.getByLabel('Code from your app').fill(authenticatorCode(key));
	await page.getByRole('button', { name: 'Turn on' }).click();
	await expect(page.getByRole('button', { name: 'Turn off' })).toBeVisible();
}

/** Signs in as the tests' admin, made afresh, and turns on two-factor, which the area asks for. */
async function signInAsAdmin(page: Page) {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	test.skip(
		!adminConfigured(),
		`name ${E2E_ADMIN_ID} in ADMIN_USER_IDS and set SUPABASE_SECRET_KEY in apps/web/.dev.vars`,
	);
	const email = `admin-${E2E_ADMIN_ID}@test.invalid`;
	await remakeAccount(E2E_ADMIN_ID, email);
	await signIn(page, email, '/account');
	expect((await page.goto('/admin'))?.status()).toBe(HTTP.forbidden);
	await turnOnTwoFactor(page);
}

test('a visitor finds no admin area', async ({ page }) => {
	expect((await page.goto('/admin'))?.status()).toBe(HTTP.notFound);
});

test('nor does an account the config does not name', async ({ page }) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	await signIn(page, freshEmail('not-admin'));
	expect((await page.request.get('/admin/stats/signups?from=2026-12-01&days=1')).status()).toBe(
		HTTP.notFound,
	);
	expect((await page.goto('/admin'))?.status()).toBe(HTTP.notFound);
	expect((await page.goto(`/admin/accounts/${E2E_ADMIN_ID}`))?.status()).toBe(HTTP.notFound);
});

test('an admin with two-factor grants an account a tier and ends it, each kept in the audit log first', async ({
	page,
}) => {
	await signInAsAdmin(page);
	await page.goto('/admin');
	await expect(page.getByRole('heading', { name: 'Admin panel', level: 1 })).toBeVisible();
	await expect(
		page.getByRole('navigation', { name: 'Admin panel' }).getByRole('link', { name: 'Accounts' }),
	).toHaveAttribute('aria-current', 'page');

	const email = freshEmail('granted');
	const id = await makeAccount(email);
	await page.getByLabel('Find an account').fill(email);
	await page.getByRole('button', { name: 'Find' }).click();
	await page.getByRole('link', { name: email }).click();
	const plan = page.getByRole('region', { name: 'Plan' });
	const facts = plan.locator('dl');
	await expect(plan.getByText('No grants, codes or purchases.')).toBeVisible();
	await expect(factOf(facts, 'Cloud worlds')).toHaveText('3');

	await actWithReason(page, plan, 'Grant Supporter', 'An end-to-end test', () =>
		page.getByLabel('Days').fill('30'),
	);
	await expect(page.getByRole('status').filter({ hasText: 'Grant added.' })).toBeVisible();
	const held = plan.getByRole('list', { name: 'Entitlements' });
	await expect(held).toContainText('Supporter');
	await expect(factOf(facts, 'Cloud worlds')).toHaveText('50');

	await actWithReason(page, held, 'End grant', 'Done testing');
	await expect(page.getByRole('status').filter({ hasText: 'Grant ended.' })).toBeVisible();
	await expect(held).toContainText('Ended');
	await expect(factOf(facts, 'Cloud worlds')).toHaveText('3');

	const kept = await auditedBy(E2E_ADMIN_ID);
	const about = kept.filter((row) => row.target_id === id).map((row) => row.action);
	expect(about).toEqual(
		expect.arrayContaining(['account.view', 'entitlement.grant', 'entitlement.end']),
	);
	const grantKept = kept.find((row) => row.target_id === id && row.action === 'entitlement.grant');
	const [granted] = await entitlementRowsOf(id);
	expect(Date.parse(grantKept?.created_at ?? '')).toBeLessThanOrEqual(
		Date.parse(granted?.created_at ?? ''),
	);

	const stats = page
		.getByRole('navigation', { name: 'Admin panel' })
		.getByRole('link', { name: 'Stats' });
	await stats.click();
	await expect(stats).toHaveAttribute('aria-current', 'page');
	await expect(page.getByRole('heading', { name: 'Largest worlds' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Most karma' })).toBeVisible();
	await expect(
		page.getByRole('group', { name: 'Daily sign-ups, last 30 days (UTC)' }).getByRole('button'),
	).toHaveCount(30);
	expect((await auditedBy(E2E_ADMIN_ID)).map((row) => row.action)).toContain('stats.view');
});

test('an admin reads a world, gives one away, brings one back, suspends an account and deletes one, each kept in the audit log first', async ({
	page,
	browser,
}) => {
	await signInAsAdmin(page);
	const ownerEmail = freshEmail('owner');
	const owner = await makeAccount(ownerEmail);
	const holt = await addWorld(ownerEmail, 'Holt');
	const gone = await addWorld(ownerEmail, 'Gone');
	await trashWorld(gone);
	const heirEmail = freshEmail('heir');
	const heir = await makeAccount(heirEmail);

	await page.goto(`/admin/accounts/${owner}`);
	const worlds = page.getByRole('list', { name: 'Owned worlds' });
	// A world as the app makes one, its document in its room: the owner signs in and makes it.
	const ownerPage = await browser.newPage();
	await signIn(ownerPage, ownerEmail);
	await makeWorld(ownerPage);
	await expect(ownerPage).toHaveURL(WORLD_PATH);
	const made = WORLD_PATH.exec(ownerPage.url())?.[1] ?? '';
	await expect(ownerPage.locator('[data-save-state]')).toHaveText('Saved');
	await ownerPage.close();
	await page.reload();
	const toRead = worlds.getByRole('listitem').filter({ hasText: 'Untitled world' });
	await actWithReason(page, toRead, 'Open read-only', 'A report of a stolen map');
	await expect(page).toHaveURL(new RegExp(`/w/${made}#view=`));
	await expect(
		page.getByRole('application', { name: 'Map canvas' }).locator('canvas'),
	).toBeVisible();
	await expect(page.getByRole('radio', { name: /^Terrain/ })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0);
	await page.goto(`/admin/accounts/${owner}`);
	const holtRow = worlds.getByRole('listitem').filter({ hasText: 'Holt' });
	await holtRow.getByRole('button', { name: 'Transfer ownership' }).click();
	await page.getByRole('dialog').getByLabel('New owner').fill(heirEmail);
	await page.getByRole('dialog').getByLabel('Reason').fill('The group moved to its new leader');
	await page.getByRole('dialog').getByRole('button', { name: 'Transfer ownership' }).click();
	await expect(worlds.getByRole('listitem').filter({ hasText: 'Holt' })).toHaveCount(0);
	expect((await worldRow(holt))?.owner_id).toBe(heir);

	const goneRow = worlds.getByRole('listitem').filter({ hasText: 'Gone' });
	await actWithReason(page, goneRow, 'Restore', 'Moved to the trash by mistake');
	await expect(goneRow.getByText('In the trash')).toHaveCount(0);
	expect((await worldRow(gone))?.deleted_at).toBeNull();

	const main = page.getByRole('main');
	await actWithReason(page, main, 'Suspend', 'Spam in a shared world');
	await expect(main.getByText(/^Suspended since/)).toBeVisible();
	const shut = await browser.newPage();
	await shut.goto('/sign-in');
	await shut.getByLabel('Email').fill(ownerEmail);
	await shut.getByRole('button', { name: 'Email me a code' }).click();
	const suspended = shut.getByText('This account is suspended.');
	await expect(suspended.or(shut.getByLabel('Code'))).toBeVisible();
	if (await shut.getByLabel('Code').isVisible()) {
		await shut.getByLabel('Code').fill(await codeSentTo(ownerEmail));
		await shut.getByRole('button', { name: 'Sign in' }).click();
	}
	await expect(suspended).toBeVisible();
	await actWithReason(page, main, 'End suspension', 'Cleared on appeal');
	await expect(main.getByRole('button', { name: 'Suspend' })).toBeVisible();

	await page.goto(`/admin/accounts/${heir}`);
	await actWithReason(page, main, 'Delete account', 'Asked to be deleted', () =>
		page.getByLabel(`Type ${heirEmail} to confirm`).fill(heirEmail),
	);
	await expect(page).toHaveURL(/\/admin$/);
	await expect(userIdOf(heirEmail)).rejects.toThrow();
	expect(await worldRow(holt)).toBeUndefined();

	const kept = (await auditedBy(E2E_ADMIN_ID)).map((row) => `${row.action} ${row.target_id}`);
	expect(kept).toEqual(
		expect.arrayContaining([
			`world.view_content ${made}`,
			`world.transfer ${holt}`,
			`world.restore ${gone}`,
			`account.suspend ${owner}`,
			`account.unsuspend ${owner}`,
			`account.delete ${heir}`,
		]),
	);
});

test('an admin takes down a world flagged from the gallery, its owner told why, and lifts the takedown, each kept in the audit log first', async ({
	page,
	browser,
}) => {
	await signInAsAdmin(page);
	const run = crypto.randomUUID().slice(0, 8);
	const note = `Slurs in the place names ${run}.`;
	const reason = `Hateful names ${run}`;
	// A world listed as the app lists one, its document in its room.
	const ownerEmail = freshEmail('lister');
	const ownerPage = await browser.newPage();
	await signIn(ownerPage, ownerEmail);
	await ageAccount(ownerEmail);
	await ownerPage.reload();
	await makeWorld(ownerPage);
	await expect(ownerPage).toHaveURL(WORLD_PATH);
	const listed = WORLD_PATH.exec(ownerPage.url())?.[1] ?? '';
	await expect(ownerPage.locator('[data-save-state]')).toHaveText('Saved');
	await ownerPage.getByRole('button', { name: 'Share' }).click();
	await ownerPage.getByRole('radio', { name: 'Gallery' }).click();
	await ownerPage.getByRole('button', { name: 'List in gallery' }).click();
	await expect(ownerPage.getByLabel('World link')).toBeVisible();
	await ownerPage.getByRole('button', { name: 'Close' }).click();

	const flagger = await (await browser.newContext()).newPage();
	await signIn(flagger, freshEmail('flagger'), `/w/${listed}`);
	await flagger.getByRole('button', { name: 'Report' }).click();
	await flagger.getByRole('radio', { name: 'Inappropriate content' }).check();
	await flagger.getByRole('textbox', { name: 'Details' }).fill(note);
	await flagger.getByRole('dialog').getByRole('button', { name: 'Report', exact: true }).click();
	await expect(flagger.getByRole('button', { name: 'You reported this world' })).toBeVisible();

	await page.goto('/admin');
	await page
		.getByRole('navigation', { name: 'Admin panel' })
		.getByRole('link', { name: /^Flags/ })
		.click();
	const flagged = page
		.getByRole('list', { name: 'Flagged worlds' })
		.getByRole('listitem')
		.filter({ hasText: note });
	await actWithReason(page, flagged, 'Take down', reason);
	await expect(page.getByRole('status')).toHaveText(
		'Taken down. The owner was emailed the reason.',
	);

	await ownerPage.reload();
	await ownerPage.getByRole('button', { name: 'Share' }).click();
	await expect(
		ownerPage.getByText(`MapKiln staff took this world down: ${reason}.`, { exact: false }),
	).toBeVisible();
	await expect(ownerPage.getByRole('radio', { name: 'Gallery' })).toBeDisabled();

	const takenDown = page
		.getByRole('list', { name: 'Worlds taken down' })
		.getByRole('listitem')
		.filter({ hasText: reason });
	await actWithReason(page, takenDown, 'Lift takedown', 'Names changed');
	await expect(page.getByRole('status')).toHaveText('Takedown lifted.');
	await ownerPage.reload();
	await ownerPage.getByRole('button', { name: 'Share' }).click();
	await expect(ownerPage.getByRole('radio', { name: 'Gallery' })).toBeEnabled();

	const kept = (await auditedBy(E2E_ADMIN_ID)).map((row) => `${row.action} ${row.target_id}`);
	expect(kept).toEqual(
		expect.arrayContaining([
			'flags.view ',
			`world.take_down ${listed}`,
			`world.lift_takedown ${listed}`,
		]),
	);
});

test('an admin clears an account’s bio and website and resets its names from its page, each kept in the audit log first', async ({
	page,
}) => {
	await signInAsAdmin(page);
	const email = freshEmail('bio');
	await makeNamedAccount(email, 'Cheap Followers');
	const id = await userIdOf(email);
	await setProfileText(id, { bio: 'Buy followers here.', website: 'https://spam.example' });
	await page.goto(`/admin/accounts/${id}`);
	const facts = page.getByRole('region', { name: 'Profile' }).locator('dl');
	await expect(factOf(facts, 'Bio')).toContainText('Buy followers here.');

	await actWithReason(page, factOf(facts, 'Bio'), 'Clear bio', 'Spam');
	await expect(page.getByRole('status').filter({ hasText: 'Bio cleared.' })).toBeVisible();
	await expect(factOf(facts, 'Bio')).toHaveText('None');
	await expect(factOf(facts, 'Website')).toContainText('https://spam.example');

	await actWithReason(page, factOf(facts, 'Website'), 'Clear website', 'Spam');
	await expect(page.getByRole('status').filter({ hasText: 'Website cleared.' })).toBeVisible();
	await expect(factOf(facts, 'Website')).toHaveText('None');

	await actWithReason(page, factOf(facts, 'Display name'), 'Reset display name', 'Spam');
	await expect(page.getByRole('status').filter({ hasText: 'Display name reset.' })).toBeVisible();
	await expect(factOf(facts, 'Display name')).toHaveText('Mapmaker');
	const username = (await factOf(facts, 'Username').locator('span').first().textContent()) ?? '';
	await actWithReason(page, factOf(facts, 'Username'), 'Reset username', 'Spam');
	await expect(page.getByRole('status').filter({ hasText: 'Username reset.' })).toBeVisible();
	await expect(factOf(facts, 'Username').locator('span').first()).not.toHaveText(username);

	const kept = (await auditedBy(E2E_ADMIN_ID))
		.filter((row) => row.target_id === id)
		.map((row) => row.action);
	expect(kept).toEqual(
		expect.arrayContaining([
			'account.clear_bio',
			'account.clear_website',
			'account.reset_display_name',
			'account.reset_username',
		]),
	);
});

test('an admin makes a batch of codes, one followed from its link puts an account on its tier and lists it as the redeemer, and the batch is deleted but for it, each kept in the audit log first', async ({
	page,
	browser,
}) => {
	await signInAsAdmin(page);
	const batch = `Testers ${crypto.randomUUID().slice(0, 8)}`;
	await page.goto('/admin');
	await page
		.getByRole('navigation', { name: 'Admin panel' })
		.getByRole('link', { name: 'Codes' })
		.click();
	await page.getByLabel('Batch name').fill(batch);
	await page.getByLabel('Prefix').fill('e2e');
	await page.getByLabel('Days').fill('30');
	await page.getByLabel('Number of codes').fill('2');
	await page.getByRole('button', { name: 'Create batch' }).click();
	const codes = (
		await page.getByLabel('2 codes not yet redeemed, one per line').inputValue()
	).split('\n');
	expect(codes).toHaveLength(2);
	expect(codes[0]).toMatch(/^E2E-\w{4}-\w{4}-\w{4}$/);
	const code = codes[0] ?? '';

	const redeemer = await (await browser.newContext()).newPage();
	await redeemer.goto(`/redeem/${code}`);
	await expect(redeemer.getByRole('link', { name: 'Sign in to redeem' })).toHaveAttribute(
		'href',
		`/sign-in?next=${encodeURIComponent(`/redeem/${code}`)}`,
	);
	const redeemerEmail = freshEmail('redeemer');
	await signIn(redeemer, redeemerEmail, `/redeem/${code}`);
	await redeemer.getByRole('button', { name: 'Redeem' }).click();
	await expect(redeemer.getByRole('status')).toContainText('Your account is on Supporter, until');
	await redeemer.goto('/account');
	await expect(redeemer.getByText(/^Supporter, until /)).toBeVisible();

	const another = await (await browser.newContext()).newPage();
	await signIn(another, freshEmail('another'), '/account');
	await another.getByLabel('Redeem a code').fill(code.toLowerCase());
	await another.getByRole('button', { name: 'Redeem' }).click();
	await expect(another.getByRole('alert')).toHaveText('That code is invalid, expired or used up.');

	await page.goto('/admin/codes');
	const listed = page
		.getByRole('list', { name: 'Batches' })
		.getByRole('listitem')
		.filter({ hasText: batch });
	await expect(listed).toContainText('1 of 2 redeemed');

	await listed.getByRole('link', { name: batch }).click();
	const redeemedBy = page.getByRole('list', { name: 'Redemptions' }).getByRole('listitem');
	await expect(redeemedBy).toHaveCount(1);
	await expect(redeemedBy).toContainText(redeemerEmail);
	await expect(redeemedBy).toContainText(code);
	await page.getByRole('button', { name: 'Delete batch' }).click();
	const dialog = page.getByRole('dialog', { name: `Delete “${batch}”` });
	await dialog.getByLabel('Reason').fill('Made in error');
	await dialog.getByRole('button', { name: 'Delete batch' }).click();
	await expect(page.getByRole('status')).toHaveText('Deleted 1 code.');
	await expect(listed).toContainText('1 of 1 redeemed');
	await expect(page.getByText('Every code in this batch is redeemed.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Delete batch' })).not.toBeVisible();

	const kept = (await auditedBy(E2E_ADMIN_ID)).map((row) => `${row.action} ${row.target_id}`);
	expect(kept).toEqual(
		expect.arrayContaining([`codes.make ${batch}`, 'codes.view ', `codes.delete ${batch}`]),
	);
});

test('an admin sets where /discord leads, and nothing but an invite is taken', async ({ page }) => {
	await signInAsAdmin(page);
	await page.goto('/admin/settings');
	const panel = page.getByRole('form', { name: 'Discord' });
	const field = panel.getByLabel('Invite link');
	const save = panel.getByRole('button', { name: 'Save' });
	const leadsTo = async () =>
		(await page.request.get('/discord', { maxRedirects: 0 })).headers().location;
	const before = await field.inputValue();
	expect(await leadsTo()).toBe(before);

	await field.fill('https://example.com/discord');
	await save.click();
	await expect(panel.getByRole('alert')).toContainText('Enter a Discord invite link');
	await expect(field).toHaveValue('https://example.com/discord');
	expect(await leadsTo()).toBe(before);

	const invite = `https://discord.gg/e2e-${crypto.randomUUID().slice(0, 8)}`;
	for (const link of [invite, before]) {
		await field.fill(link);
		await save.click();
		await expect(panel.getByRole('status')).toHaveText('Discord link saved.');
		await expect(field).toHaveValue(link);
		expect(await leadsTo()).toBe(link);
	}

	const kept = await auditedBy(E2E_ADMIN_ID);
	expect(kept.filter((row) => row.action === 'settings.discord').length).toBeGreaterThan(1);
});

test('an admin sees who signed up on a day behind its column, each leading to their account', async ({
	page,
}) => {
	await signInAsAdmin(page);
	const email = freshEmail('signed-up');
	const id = await makeAccount(email);
	await page.goto('/admin/stats');
	const days = page
		.getByRole('group', { name: 'Daily sign-ups, last 30 days (UTC)' })
		.getByRole('button');
	const dialog = page.getByRole('dialog', { name: /^Sign-ups on / });
	await expect(async () => {
		await days.last().click();
		await expect(dialog).toBeVisible({ timeout: DIALOG_LOOK_MS });
	}).toPass();
	await expect(factOf(dialog, 'Signed up with')).toContainText('Email');
	await expect(
		dialog.getByRole('list', { name: 'Accounts' }).getByRole('link').first(),
	).toBeVisible();
	const answer = await page.request.get(
		`/admin/stats/signups?from=${new Date().toISOString().slice(0, 10)}&days=1`,
	);
	expect((await answer.json()).total).toBeGreaterThan(0);
	expect((await page.request.get('/admin/stats/signups?from=soon&days=1')).status()).toBe(422);
	const link = dialog.getByRole('link').first();
	await expect(link).toHaveAttribute('href', /^\/admin\/accounts\/[0-9a-f-]{36}$/);
	expect((await page.goto(`/admin/accounts/${id}`))?.status()).toBe(200);

	const kept = (await auditedBy(E2E_ADMIN_ID)).map(({ action }) => action);
	expect(kept).toContain('stats.signups');
});
