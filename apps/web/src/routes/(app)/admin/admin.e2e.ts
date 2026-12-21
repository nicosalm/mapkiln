// The admin area (PLAN D43–D47). A visitor finds none. Against the local Supabase, on demand
// (`ACCOUNTS=1 pnpm --filter web test:e2e admin`): an account the config does not name finds none
// either, and the tests' admin, made afresh under the id ADMIN_USER_IDS names, is asked for
// two-factor, then grants and ends tiers, acts on accounts, their profiles and worlds, reviews flags and copyright
// notices and makes and deletes grant codes, each request kept in the audit log before it ran.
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
	shareWorld,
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
async function actWithReason(page: Page, row: Locator, button: string, reason: string) {
	const dialog = page.getByRole('dialog');
	await expect(async () => {
		await row.getByRole('button', { name: button, exact: true }).click();
		await expect(dialog).toBeVisible({ timeout: DIALOG_LOOK_MS });
	}).toPass();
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
	expect((await page.goto('/admin'))?.status()).toBe(HTTP.notFound);
	expect((await page.goto(`/admin/accounts/${E2E_ADMIN_ID}`))?.status()).toBe(HTTP.notFound);
});

test('an admin with two-factor grants an account a tier and ends it, each kept in the audit log first', async ({
	page,
}) => {
	await signInAsAdmin(page);
	await page.goto('/admin');
	await expect(page.getByRole('heading', { name: 'Admin', level: 1 })).toBeVisible();
	await expect(
		page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Accounts' }),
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

	await plan.getByLabel('Days').fill('30');
	await plan.getByLabel('Reason').fill('An end-to-end test');
	await plan.getByRole('button', { name: 'Grant' }).click();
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
		.getByRole('navigation', { name: 'Admin' })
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

	const standing = page.getByRole('region', { name: 'Suspend or delete' });
	await standing.getByLabel('Reason').first().fill('Spam in a shared world');
	await standing.getByRole('button', { name: 'Suspend' }).click();
	await expect(standing.getByRole('heading', { name: /^Suspended since/ })).toBeVisible();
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
	await standing.getByLabel('Reason').first().fill('Cleared on appeal');
	await standing.getByRole('button', { name: 'End suspension' }).click();
	await expect(standing.getByRole('button', { name: 'Suspend' })).toBeVisible();

	await page.goto(`/admin/accounts/${heir}`);
	await standing.getByLabel('Reason').nth(1).fill('Asked to be deleted');
	await standing.getByLabel(`Type ${heirEmail} to confirm`).fill(heirEmail);
	await standing.getByRole('button', { name: 'Delete account' }).click();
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
	await flagger.getByLabel('Details').fill(note);
	await flagger.getByRole('dialog').getByRole('button', { name: 'Report', exact: true }).click();
	await expect(flagger.getByRole('button', { name: 'You reported this world' })).toBeVisible();

	await page.goto('/admin');
	await page
		.getByRole('navigation', { name: 'Admin' })
		.getByRole('link', { name: /^Flags/ })
		.click();
	const flagged = page
		.getByRole('list', { name: 'Flagged worlds' })
		.getByRole('listitem')
		.filter({ hasText: note });
	await actWithReason(page, flagged, 'Take down for the terms', reason);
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

test('a visitor’s copyright notice is reviewed, the world taken down as a strike, its owner’s counter-notice sent on and the takedown lifted, each kept in the audit log first', async ({
	page,
	browser,
	baseURL,
}) => {
	await signInAsAdmin(page);
	const run = crypto.randomUUID().slice(0, 8);
	const name = `Holt ${run}`;
	const work = `The Atlas of Holt ${run}`;
	const reason = `A notice says its coast copies the Atlas of Holt ${run}`;
	const claimant = freshEmail('claimant');
	const ownerEmail = freshEmail('noticed');
	await makeAccount(ownerEmail);
	const world = await addWorld(ownerEmail, name);
	await shareWorld(world, 'listed');

	// Anyone sends a notice, with no account.
	const visitor = await (await browser.newContext()).newPage();
	await visitor.goto('/copyright');
	await visitor.getByLabel('World link').fill(`${baseURL}/w/${world}`);
	await visitor.getByLabel('Copyrighted work').fill(work);
	await visitor.getByLabel('Infringing material').fill('Its coast copies plate 4.');
	await visitor.getByLabel('Your name').fill('Rae Marsh');
	await visitor.getByLabel('Email address').fill(claimant);
	await visitor.getByLabel('Signature: your full name').fill('Rae Marsh');
	await visitor.getByRole('button', { name: 'Send notice' }).click();
	await expect(visitor.getByRole('status')).toContainText('Notice sent');

	await page.goto('/admin/flags');
	// The world's own row, which holds the notice's: the first of the two that carry its words.
	const noticed = page
		.getByRole('list', { name: 'Flagged worlds' })
		.getByRole('listitem')
		.filter({ hasText: work })
		.first();
	await expect(noticed).toContainText('Claimant Rae Marsh');
	await expect(noticed).toContainText(`Claimant’s email ${claimant}`);
	await actWithReason(page, noticed, 'Take down for copyright', reason);
	await expect(page.getByRole('status')).toHaveText(
		'Taken down for copyright: strike 1 of 3 against its owner. The owner was emailed the reason.',
	);
	expect((await worldRow(world))?.visibility).toBe('private');

	// The owner answers from the copyright policy's page, where the email leads.
	const ownerPage = await (await browser.newContext()).newPage();
	await signIn(ownerPage, ownerEmail, '/copyright');
	const takedown = ownerPage.getByRole('region', { name: `Takedown of ${name}` });
	await expect(takedown).toContainText(reason);
	await takedown.getByLabel('Your name').fill('Ada Lane');
	await takedown.getByLabel('Postal address').fill('1 Mill Lane, Holt');
	await takedown.getByLabel('Telephone number').fill('555 0199');
	await takedown.getByLabel('Signature: your full name').fill('Ada Lane');
	await takedown.getByRole('button', { name: 'Send counter-notice' }).click();
	await expect(takedown.getByRole('status')).toContainText('You answered on');

	await page.reload();
	const takenDown = page
		.getByRole('list', { name: 'Worlds taken down' })
		.getByRole('listitem')
		.filter({ hasText: reason });
	await expect(takenDown).toContainText('For copyright: the owner has 1 of 3 strikes');
	await expect(takenDown).toContainText('Ada Lane, 555 0199, 1 Mill Lane, Holt');
	await actWithReason(page, takenDown, 'Forward counter-notice', 'The counter-notice is whole');
	await expect(page.getByRole('status')).toHaveText('Counter-notice forwarded.');
	await expect(takenDown.getByRole('button', { name: 'Forward counter-notice' })).toHaveCount(0);
	await actWithReason(page, takenDown, 'Lift takedown', 'No court was asked within the wait');
	await expect(page.getByRole('status')).toHaveText('Takedown lifted.');
	await ownerPage.reload();
	await expect(ownerPage.getByRole('region', { name: `Takedown of ${name}` })).toHaveCount(0);

	const kept = (await auditedBy(E2E_ADMIN_ID)).map((row) => `${row.action} ${row.target_id}`);
	expect(kept).toEqual(
		expect.arrayContaining([
			`world.take_down ${world}`,
			`world.send_counter_notice ${world}`,
			`world.lift_takedown ${world}`,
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
		.getByRole('navigation', { name: 'Admin' })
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
	await expect(redeemer.getByRole('status')).toContainText('Your account is on Supporter until');
	await redeemer.goto('/account');
	await expect(redeemer.getByText(/^Supporter, until /)).toBeVisible();

	const another = await (await browser.newContext()).newPage();
	await signIn(another, freshEmail('another'), '/account');
	await another.getByLabel('Redeem a code').fill(code.toLowerCase());
	await another.getByRole('button', { name: 'Redeem' }).click();
	await expect(another.getByRole('alert')).toHaveText(
		'That code does not work. Check it, or ask whoever gave it to you.',
	);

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
